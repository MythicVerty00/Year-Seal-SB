package dev.beachballpredictor;

import dev.beachballpredictor.config.KeybindHandler;
import dev.beachballpredictor.config.ModConfig;
import dev.beachballpredictor.config.ModConfigScreen;
import dev.beachballpredictor.detect.AreaDetector;
import dev.beachballpredictor.detect.BeachBallDetector;
import dev.beachballpredictor.dev.DevelopmentInspector;
import dev.beachballpredictor.dev.DiagnosticRecorder;
import dev.beachballpredictor.physics.BallMovementTracker;
import dev.beachballpredictor.physics.GroundHeightSampler;
import dev.beachballpredictor.physics.LandingPredictor;
import dev.beachballpredictor.render.WorldMarkerRenderer;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandManager;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayConnectionEvents;
import net.fabricmc.fabric.api.client.rendering.v1.level.LevelRenderEvents;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.decoration.ArmorStand;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.shapes.VoxelShape;

import java.nio.file.Path;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Main client-side entrypoint for Beach Ball Predictor (Minecraft Fabric 26.2+ unobfuscated).
 * Strictly visual assistance only: no player movement, camera control, simulated clicks,
 * custom packets, or network calls.
 */
public final class BeachBallPredictorClient implements ClientModInitializer {
    public static final String MOD_ID = "beachballpredictor";

    private ModConfig config;
    private BeachBallDetector detector;
    private AreaDetector areaDetector;
    private DevelopmentInspector inspector;
    private DiagnosticRecorder diagnosticRecorder;
    private LandingPredictor predictor;
    private WorldMarkerRenderer renderer;

    private final Map<UUID, BallMovementTracker> trackers = new HashMap<>();
    private final Map<UUID, LandingPredictor.PredictionResult> predictions = new HashMap<>();
    private final Set<UUID> seenThisTick = new HashSet<>();
    private final BlockPos.MutableBlockPos scratchBlockPos = new BlockPos.MutableBlockPos();

    private long clientTickCounter = 0L;
    private ClientLevel lastLevel = null;

    @Override
    public void onInitializeClient() {
        this.config = ModConfig.load();
        this.detector = new BeachBallDetector();
        this.areaDetector = new AreaDetector();
        this.inspector = new DevelopmentInspector(detector);
        this.diagnosticRecorder = new DiagnosticRecorder();
        this.predictor = new LandingPredictor();
        this.renderer = new WorldMarkerRenderer();

        KeybindHandler.register();
        registerCommands();

        ClientTickEvents.END_CLIENT_TICK.register(this::onClientTick);

        // Fabric 26.2+ LevelRenderEvents.BEFORE_GIZMOS + Gizmos API works on both OpenGL and Vulkan.
        LevelRenderEvents.BEFORE_GIZMOS.register(context -> {
            if (config.enabled) {
                renderer.render(config, predictions);
            }
        });

        ClientPlayConnectionEvents.DISCONNECT.register((handler, minecraft) -> clearAllState());
    }

    private void onClientTick(Minecraft minecraft) {
        clientTickCounter++;
        handleKeybinds(minecraft);

        if (minecraft.level == null || minecraft.player == null) {
            if (lastLevel != null) {
                clearAllState();
                lastLevel = null;
            }
            return;
        }

        // Detect world/server transfers cleanly and drop stale predictions.
        if (minecraft.level != lastLevel) {
            clearAllState();
            lastLevel = minecraft.level;
        }

        boolean allowed = areaDetector.isTrackingAllowed(minecraft, config, clientTickCounter);
        if (!allowed) {
            if (!trackers.isEmpty()) {
                clearTrackingOnly();
            }
            return;
        }

        if (clientTickCounter % config.scanIntervalTicks != 0) {
            return;
        }

        seenThisTick.clear();
        double maxDistSq = config.maxTrackDistance * config.maxTrackDistance;
        GroundHeightSampler sampler = createGroundSampler(minecraft.level);
        long nowMs = System.currentTimeMillis();

        // Scan only loaded ArmorStand candidates within range (never inside the render pass).
        for (Entity entity : minecraft.level.entitiesForRendering()) {
            if (!(entity instanceof ArmorStand stand)) {
                continue;
            }
            if (!stand.isAlive() || stand.isRemoved()) {
                continue;
            }
            if (stand.distanceToSqr(minecraft.player) > maxDistSq) {
                continue;
            }

            BeachBallDetector.MatchResult match = detector.evaluate(stand, config);
            if (!match.shouldTrack(config)) {
                continue;
            }

            UUID uuid = stand.getUUID();
            if (trackers.size() >= config.maxTrackedBalls && !trackers.containsKey(uuid)) {
                continue;
            }

            seenThisTick.add(uuid);
            BallMovementTracker tracker = trackers.computeIfAbsent(uuid, BallMovementTracker::new);
            BallMovementTracker.UpdateEvent event = tracker.addSample(
                    clientTickCounter,
                    nowMs,
                    stand.getX(),
                    stand.getY(),
                    stand.getZ()
            );

            LandingPredictor.PredictionResult prediction = predictor.predict(tracker, sampler);
            if (prediction.valid) {
                predictions.put(uuid, prediction);
            } else {
                predictions.remove(uuid);
            }

            if (config.developmentMode && config.diagnosticRecordingEnabled) {
                diagnosticRecorder.recordTick(uuid, tracker, prediction, event, stand.getX(), stand.getY(), stand.getZ());
            }
        }

        // Remove stale, despawned, landed, or no-longer-matching balls.
        Iterator<Map.Entry<UUID, BallMovementTracker>> it = trackers.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<UUID, BallMovementTracker> entry = it.next();
            UUID uuid = entry.getKey();
            BallMovementTracker tracker = entry.getValue();
            if (!seenThisTick.contains(uuid) || clientTickCounter - tracker.getLastTick() > 20L) {
                it.remove();
                predictions.remove(uuid);
                renderer.removeSmoothState(uuid);
            }
        }
    }

    private void handleKeybinds(Minecraft minecraft) {
        while (KeybindHandler.togglePredictor.consumeClick()) {
            config.enabled = !config.enabled;
            config.save();
            if (!config.enabled) {
                clearTrackingOnly();
            }
            sendMessage(minecraft, "Beach Ball Predictor: " + (config.enabled ? "ON" : "OFF"));
        }

        while (KeybindHandler.openConfig.consumeClick()) {
            minecraft.setScreen(new ModConfigScreen(minecraft.screen, config, this::onConfigChanged));
        }

        while (KeybindHandler.inspectTarget.consumeClick()) {
            if (!config.developmentMode) {
                sendMessage(minecraft, "Enable Development Mode in settings (/bbp config) to use the inspector.");
            } else {
                sendMessage(minecraft, inspector.inspectTargeted(minecraft, config, true));
            }
        }

        while (KeybindHandler.copyInspection.consumeClick()) {
            if (config.developmentMode) {
                sendMessage(minecraft, inspector.copyLastReport(minecraft));
            }
        }
    }

    private void registerCommands() {
        ClientCommandRegistrationCallback.EVENT.register((dispatcher, registryAccess) ->
            dispatcher.register(ClientCommandManager.literal("bbp")
                .then(ClientCommandManager.literal("toggle").executes(ctx -> {
                    config.enabled = !config.enabled;
                    config.save();
                    if (!config.enabled) {
                        clearTrackingOnly();
                    }
                    sendMessage(ctx.getSource().getClient(), "Beach Ball Predictor: " + (config.enabled ? "ON" : "OFF"));
                    return 1;
                }))
                .then(ClientCommandManager.literal("config").executes(ctx -> {
                    Minecraft minecraft = ctx.getSource().getClient();
                    minecraft.execute(() -> minecraft.setScreen(new ModConfigScreen(minecraft.screen, config, this::onConfigChanged)));
                    return 1;
                }))
                .then(ClientCommandManager.literal("reload").executes(ctx -> {
                    this.config = ModConfig.load();
                    clearTrackingOnly();
                    sendMessage(ctx.getSource().getClient(),
                            "Reloaded config (" + config.verifiedSignatures.size() + " verified signatures).");
                    return 1;
                }))
                .then(ClientCommandManager.literal("status").executes(ctx -> {
                    String msg = "Enabled=" + config.enabled
                            + " | DevMode=" + config.developmentMode
                            + " | VerifiedSigs=" + config.verifiedSignatures.size()
                            + " | Tracked=" + trackers.size()
                            + " | AreaMode=" + config.areaFilterMode;
                    sendMessage(ctx.getSource().getClient(), msg);
                    return 1;
                }))
                .then(ClientCommandManager.literal("inspect")
                    .executes(ctx -> {
                        if (!config.developmentMode) {
                            sendMessage(ctx.getSource().getClient(), "Development Mode is OFF. Enable it in /bbp config first.");
                            return 0;
                        }
                        sendMessage(ctx.getSource().getClient(), inspector.inspectTargeted(ctx.getSource().getClient(), config, false));
                        return 1;
                    })
                    .then(ClientCommandManager.literal("nearest").executes(ctx -> {
                        if (!config.developmentMode) {
                            sendMessage(ctx.getSource().getClient(), "Development Mode is OFF. Enable it in /bbp config first.");
                            return 0;
                        }
                        sendMessage(ctx.getSource().getClient(), inspector.inspectNearestHeadStand(ctx.getSource().getClient(), config));
                        return 1;
                    })))
                .then(ClientCommandManager.literal("copy").executes(ctx -> {
                    if (!config.developmentMode) {
                        sendMessage(ctx.getSource().getClient(), "Development Mode is OFF. Enable it in /bbp config first.");
                        return 0;
                    }
                    sendMessage(ctx.getSource().getClient(), inspector.copyLastReport(ctx.getSource().getClient()));
                    return 1;
                }))
                .then(ClientCommandManager.literal("record").executes(ctx -> {
                    if (!config.developmentMode) {
                        sendMessage(ctx.getSource().getClient(), "Enable Development Mode before recording diagnostics.");
                        return 0;
                    }
                    config.diagnosticRecordingEnabled = !config.diagnosticRecordingEnabled;
                    config.save();
                    sendMessage(ctx.getSource().getClient(),
                            "Diagnostic recording: " + (config.diagnosticRecordingEnabled ? "ON" : "OFF"));
                    return 1;
                }))
                .then(ClientCommandManager.literal("export").executes(ctx -> {
                    try {
                        Path file = diagnosticRecorder.exportToFile();
                        sendMessage(ctx.getSource().getClient(), "Exported diagnostics to " + file.getFileName());
                        return 1;
                    } catch (Exception ex) {
                        sendMessage(ctx.getSource().getClient(), "Export failed: " + ex.getMessage());
                        return 0;
                    }
                }))
            )
        );
    }

    private GroundHeightSampler createGroundSampler(ClientLevel level) {
        final boolean includeWater = config.treatWaterAsGround;
        return (x, z, startY, minY) -> {
            int bx = (int) Math.floor(x);
            int bz = (int) Math.floor(z);
            int topBlockY = Math.min(level.getMaxY(), (int) Math.ceil(startY));
            int bottomBlockY = Math.max(level.getMinY(), (int) Math.floor(minY));

            for (int y = topBlockY; y >= bottomBlockY; y--) {
                scratchBlockPos.set(bx, y, bz);
                BlockState state = level.getBlockState(scratchBlockPos);
                if (state.isAir()) {
                    continue;
                }
                if (includeWater && !state.getFluidState().isEmpty()) {
                    return y + state.getFluidState().getHeight(level, scratchBlockPos);
                }
                VoxelShape shape = state.getCollisionShape(level, scratchBlockPos);
                if (!shape.isEmpty()) {
                    double surfaceY = y + shape.max(Direction.Axis.Y);
                    if (surfaceY <= startY + 1.0) {
                        return surfaceY;
                    }
                }
            }
            return minY;
        };
    }

    private void onConfigChanged() {
        areaDetector.reset();
        if (!config.enabled) {
            clearTrackingOnly();
        }
    }

    private void clearTrackingOnly() {
        trackers.clear();
        predictions.clear();
        renderer.clearSmoothState();
    }

    private void clearAllState() {
        clearTrackingOnly();
        areaDetector.reset();
        inspector.clear();
    }

    private static void sendMessage(Minecraft minecraft, String text) {
        if (minecraft.player != null) {
            minecraft.player.sendSystemMessage(Component.literal("[BeachBall] " + text));
        }
    }
}
