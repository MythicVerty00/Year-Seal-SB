import { ModBuildConfig, ModFileEntry } from './types';

export function buildCoreJavaFiles(cfg: ModBuildConfig): ModFileEntry[] {
  const modConfigJava = `package dev.beachballpredictor.config;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.io.Reader;
import java.io.Writer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/**
 * Persistent configuration stored at config/beachballpredictor.json.
 * Uses Gson (bundled with Minecraft) to avoid external dependencies.
 */
public final class ModConfig {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();
    private static final Path CONFIG_PATH = FabricLoader.getInstance()
            .getConfigDir()
            .resolve("beachballpredictor.json");

    public enum LowConfidenceMode {
        HIDE,
        MUTED
    }

    public enum AreaFilterMode {
        MANUAL,
        SCOREBOARD_KEYWORDS
    }

    /**
     * Explicit verified signature required to confirm an airborne entity is a beach ball.
     * No unverified SkyBlock texture URL or ID is hardcoded by default.
     */
    public static class VerifiedSignature {
        public String label = "User-Verified Beach Ball";
        public String entityType = "minecraft:armor_stand";
        public boolean requireInvisible = true;
        public String headItemId = "minecraft:player_head";
        public String textureSha256 = "";
        public String textureUrlContains = "";
        public String customId = "";
        public String displayNameContains = "";
    }

    // Main controls
    public boolean enabled = true;
    public boolean landingMarkerEnabled = true;
    public String markerColorHex = "${cfg.defaultMarkerColor}";
    public double markerRadius = ${cfg.defaultMarkerRadius.toFixed(2)};
    public double markerOpacity = ${cfg.defaultMarkerOpacity.toFixed(2)};
    public boolean verticalPinEnabled = true;

    // Trajectory arc & ETA
    public boolean trajectoryArcEnabled = true;
    public String arcColorHex = "${cfg.defaultArcColor}";
    public double arcOpacity = ${cfg.defaultArcOpacity.toFixed(2)};
    public boolean landingTimeEnabled = true;
    public LowConfidenceMode lowConfidenceMode = LowConfidenceMode.MUTED;

    // Scanning & tracking bounds
    public double maxTrackDistance = 64.0;
    public int maxTrackedBalls = 16;
    public int scanIntervalTicks = 1;
    public boolean treatWaterAsGround = true;

    // Event area activation (defaults to MANUAL until verified keywords are supplied)
    public AreaFilterMode areaFilterMode = AreaFilterMode.MANUAL;
    public List<String> eventAreaKeywords = new ArrayList<>();

    // Development & diagnostics (strictly disabled by default)
    public boolean developmentMode = false;
    public boolean allowUnverifiedCandidatesInDev = false;
    public boolean diagnosticRecordingEnabled = false;

    // Verified airborne signatures added after inspecting in-game
    public List<VerifiedSignature> verifiedSignatures = new ArrayList<>();

    public static Path getConfigPath() {
        return CONFIG_PATH;
    }

    public static ModConfig load() {
        if (Files.exists(CONFIG_PATH)) {
            try (Reader reader = Files.newBufferedReader(CONFIG_PATH)) {
                ModConfig loaded = GSON.fromJson(reader, ModConfig.class);
                if (loaded != null) {
                    loaded.sanitize();
                    return loaded;
                }
            } catch (IOException | RuntimeException ex) {
                System.err.println("[BeachBallPredictor] Failed to load config, using defaults: " + ex.getMessage());
            }
        }
        ModConfig defaults = new ModConfig();
        defaults.sanitize();
        defaults.save();
        return defaults;
    }

    public void save() {
        sanitize();
        try {
            Files.createDirectories(CONFIG_PATH.getParent());
            try (Writer writer = Files.newBufferedWriter(CONFIG_PATH)) {
                GSON.toJson(this, writer);
            }
        } catch (IOException ex) {
            System.err.println("[BeachBallPredictor] Failed to save config: " + ex.getMessage());
        }
    }

    public void sanitize() {
        if (markerColorHex == null || !isValidHex(markerColorHex)) {
            markerColorHex = "${cfg.defaultMarkerColor}";
        }
        if (arcColorHex == null || !isValidHex(arcColorHex)) {
            arcColorHex = "${cfg.defaultArcColor}";
        }
        markerRadius = clamp(markerRadius, 0.35, 3.0);
        markerOpacity = clamp(markerOpacity, 0.1, 1.0);
        arcOpacity = clamp(arcOpacity, 0.1, 1.0);
        maxTrackDistance = clamp(maxTrackDistance, 8.0, 128.0);
        maxTrackedBalls = (int) clamp(maxTrackedBalls, 1, 64);
        scanIntervalTicks = (int) clamp(scanIntervalTicks, 1, 5);
        if (lowConfidenceMode == null) {
            lowConfidenceMode = LowConfidenceMode.MUTED;
        }
        if (areaFilterMode == null) {
            areaFilterMode = AreaFilterMode.MANUAL;
        }
        if (eventAreaKeywords == null) {
            eventAreaKeywords = new ArrayList<>();
        }
        if (verifiedSignatures == null) {
            verifiedSignatures = new ArrayList<>();
        }
    }

    public int parseMarkerColorRgb() {
        return parseHexRgb(markerColorHex, 0x0D9488);
    }

    public int parseArcColorRgb() {
        return parseHexRgb(arcColorHex, 0x38BDF8);
    }

    public static boolean isValidHex(String value) {
        String clean = value.startsWith("#") ? value.substring(1) : value;
        if (clean.length() != 6) {
            return false;
        }
        for (int i = 0; i < 6; i++) {
            char c = clean.charAt(i);
            boolean hex = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
            if (!hex) {
                return false;
            }
        }
        return true;
    }

    private static int parseHexRgb(String value, int fallback) {
        if (value == null) return fallback;
        String clean = value.startsWith("#") ? value.substring(1) : value;
        if (clean.length() != 6) return fallback;
        try {
            return Integer.parseInt(clean, 16) & 0xFFFFFF;
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }

    private static double clamp(double value, double min, double max) {
        if (Double.isNaN(value) || Double.isInfinite(value)) return min;
        return Math.max(min, Math.min(max, value));
    }
}
`;

  const keybindHandlerJava = `package dev.beachballpredictor.config;

import com.mojang.blaze3d.platform.InputConstants;
import dev.beachballpredictor.BeachBallPredictorClient;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.minecraft.client.KeyMapping;
import net.minecraft.resources.Identifier;

/**
 * Registers configurable client key mappings using the Fabric 26.2+ KeyMappingHelper API.
 */
public final class KeybindHandler {
    public static final KeyMapping.Category CATEGORY = KeyMapping.Category.register(
            Identifier.fromNamespaceAndPath(BeachBallPredictorClient.MOD_ID, "controls")
    );

    public static KeyMapping togglePredictor;
    public static KeyMapping openConfig;
    public static KeyMapping inspectTarget;
    public static KeyMapping copyInspection;

    private KeybindHandler() {}

    public static void register() {
        togglePredictor = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.beachballpredictor.toggle",
                InputConstants.Type.KEYBOARD,
                InputConstants.KEY_B,
                CATEGORY
        ));
        openConfig = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.beachballpredictor.open_config",
                InputConstants.Type.KEYBOARD,
                InputConstants.KEY_O,
                CATEGORY
        ));
        inspectTarget = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.beachballpredictor.inspect",
                InputConstants.Type.KEYBOARD,
                InputConstants.KEY_I,
                CATEGORY
        ));
        copyInspection = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.beachballpredictor.copy_inspection",
                InputConstants.Type.KEYBOARD,
                InputConstants.UNKNOWN.getValue(),
                CATEGORY
        ));
    }
}
`;

  const areaDetectorJava = `package dev.beachballpredictor.detect;

import dev.beachballpredictor.config.ModConfig;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import net.minecraft.world.scores.DisplaySlot;
import net.minecraft.world.scores.Objective;
import net.minecraft.world.scores.PlayerScoreEntry;
import net.minecraft.world.scores.PlayerTeam;
import net.minecraft.world.scores.Scoreboard;

import java.util.Locale;

/**
 * Checks whether automatic tracking is allowed in the current area.
 *
 * Defaults to MANUAL mode so no unverified Hypixel SkyBlock area string is invented.
 * Players can optionally switch to SCOREBOARD_KEYWORDS after verifying the exact
 * sidebar text displayed during Year of the Seal.
 */
public final class AreaDetector {
    private long lastCheckTick = -100L;
    private boolean cachedInArea = true;

    public boolean isTrackingAllowed(Minecraft minecraft, ModConfig config, long clientTick) {
        if (!config.enabled) {
            return false;
        }
        if (config.areaFilterMode == ModConfig.AreaFilterMode.MANUAL) {
            return true;
        }
        if (config.eventAreaKeywords.isEmpty()) {
            return true;
        }
        if (clientTick - lastCheckTick < 20L) {
            return cachedInArea;
        }
        lastCheckTick = clientTick;
        cachedInArea = matchesSidebarKeywords(minecraft, config);
        return cachedInArea;
    }

    public void reset() {
        lastCheckTick = -100L;
        cachedInArea = true;
    }

    private boolean matchesSidebarKeywords(Minecraft minecraft, ModConfig config) {
        if (minecraft.level == null) {
            return false;
        }
        Scoreboard scoreboard = minecraft.level.getScoreboard();
        Objective sidebar = scoreboard.getDisplayObjective(DisplaySlot.SIDEBAR);
        if (sidebar == null) {
            return false;
        }

        StringBuilder sb = new StringBuilder();
        sb.append(stripFormatting(sidebar.getDisplayName().getString())).append('\\n');

        for (PlayerScoreEntry entry : scoreboard.listPlayerScores(sidebar)) {
            if (entry.isHidden()) {
                continue;
            }
            String owner = entry.owner();
            PlayerTeam team = scoreboard.getPlayersTeam(owner);
            Component formatted = PlayerTeam.formatNameForTeam(team, Component.literal(owner));
            sb.append(stripFormatting(formatted.getString())).append('\\n');
        }

        String lower = sb.toString().toLowerCase(Locale.ROOT);
        for (String keyword : config.eventAreaKeywords) {
            if (keyword != null && !keyword.isBlank()) {
                if (lower.contains(keyword.trim().toLowerCase(Locale.ROOT))) {
                    return true;
                }
            }
        }
        return false;
    }

    private static String stripFormatting(String input) {
        if (input == null || input.isEmpty()) {
            return "";
        }
        StringBuilder out = new StringBuilder(input.length());
        for (int i = 0; i < input.length(); i++) {
            char c = input.charAt(i);
            if (c == '\\u00A7' && i + 1 < input.length()) {
                i++;
                continue;
            }
            out.append(c);
        }
        return out.toString();
    }
}
`;

  const clientMainJava = `package dev.beachballpredictor;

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
`;

  return [
    {
      path: 'src/main/java/dev/beachballpredictor/BeachBallPredictorClient.java',
      language: 'java',
      category: 'Core & Config',
      summary: '26.2+ client initializer using LevelRenderEvents.BEFORE_GIZMOS, ClientLevel, ArmorStand, and /bbp commands.',
      content: clientMainJava,
    },
    {
      path: 'src/main/java/dev/beachballpredictor/config/ModConfig.java',
      language: 'java',
      category: 'Core & Config',
      summary: 'Gson configuration persisted to config/beachballpredictor.json with verified signatures.',
      content: modConfigJava,
    },
    {
      path: 'src/main/java/dev/beachballpredictor/config/KeybindHandler.java',
      language: 'java',
      category: 'Core & Config',
      summary: '26.2+ KeyMappingHelper and KeyMapping.Category registration (B toggle, O settings, I inspect).',
      content: keybindHandlerJava,
    },
    {
      path: 'src/main/java/dev/beachballpredictor/detect/AreaDetector.java',
      language: 'java',
      category: 'Core & Config',
      summary: 'Manual activation by default plus optional scoreboard sidebar keyword filter.',
      content: areaDetectorJava,
    },
  ];
}
