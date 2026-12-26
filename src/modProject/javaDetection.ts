import { ModFileEntry } from './types';

export function buildDetectionJavaFiles(): ModFileEntry[] {
  const detectorJava = `package dev.beachballpredictor.detect;

import com.mojang.authlib.GameProfile;
import com.mojang.authlib.properties.Property;
import dev.beachballpredictor.config.ModConfig;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.decoration.ArmorStand;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.component.CustomData;
import net.minecraft.world.item.component.ResolvableProfile;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.Collection;
import java.util.HexFormat;
import java.util.Locale;

/**
 * Identifies candidate airborne beach ball entities (Minecraft 26.2+ unobfuscated).
 *
 * Preliminary note (NOT yet verified in-game):
 * - Inventory item may be a custom-textured player head with SkyBlock ID BOUNCY_BEACH_BALL.
 * - Airborne entity is reportedly an invisible ArmorStand wearing that head.
 *
 * Therefore, this detector NEVER assumes an unverified texture hash or custom ID.
 * Confirmed matches occur ONLY against entries explicitly added to
 * config.verifiedSignatures after inspecting an actual ball in-game.
 */
public final class BeachBallDetector {

    public record HeadMetadata(
            boolean hasHead,
            String itemId,
            String displayName,
            String customId,
            String rawCustomDataSummary,
            String profileName,
            String profileUuid,
            String textureBase64,
            String decodedTextureJson,
            String textureUrl,
            String textureSha256
    ) {
        public static final HeadMetadata EMPTY = new HeadMetadata(
                false, "minecraft:air", "", "", "", "", "", "", "", "", ""
        );
    }

    public record MatchResult(boolean confirmedMatch, boolean devCandidate, String reason) {
        public boolean shouldTrack(ModConfig config) {
            if (confirmedMatch) {
                return true;
            }
            return config.developmentMode && config.allowUnverifiedCandidatesInDev && devCandidate;
        }
    }

    public MatchResult evaluate(ArmorStand stand, ModConfig config) {
        ItemStack head = stand.getItemBySlot(EquipmentSlot.HEAD);
        if (head.isEmpty()) {
            return new MatchResult(false, false, "Empty head slot");
        }

        String itemId = BuiltInRegistries.ITEM.getKey(head.getItem()).toString();
        boolean isPlayerHead = head.is(Items.PLAYER_HEAD);
        boolean invisible = stand.isInvisible();
        HeadMetadata meta = extractHeadMetadata(head);

        for (ModConfig.VerifiedSignature sig : config.verifiedSignatures) {
            if (sig == null) continue;
            if (matchesSignature(stand, itemId, invisible, meta, sig)) {
                return new MatchResult(true, true, "Matched verified signature: " + sig.label);
            }
        }

        boolean candidate = invisible && isPlayerHead && !meta.textureSha256().isEmpty();
        if (config.verifiedSignatures.isEmpty()) {
            return new MatchResult(false, candidate, "No verified signatures configured yet");
        }
        return new MatchResult(false, candidate, "Did not match verified signatures");
    }

    public HeadMetadata extractHeadMetadata(ItemStack head) {
        if (head == null || head.isEmpty()) {
            return HeadMetadata.EMPTY;
        }

        Identifier id = BuiltInRegistries.ITEM.getKey(head.getItem());
        String itemId = id.toString();
        String displayName = head.getHoverName().getString();

        String customId = "";
        String customSummary = "";
        CustomData customData = head.get(DataComponents.CUSTOM_DATA);
        if (customData != null) {
            CompoundTag tag = customData.copyTag();
            customSummary = truncate(tag.toString(), 400);
            customId = findCustomId(tag);
        }

        String profileName = "";
        String profileUuid = "";
        String textureB64 = "";
        String decodedJson = "";
        String textureUrl = "";
        String textureSha256 = "";

        ResolvableProfile resolvable = head.get(DataComponents.PROFILE);
        if (resolvable != null) {
            GameProfile profile = resolvable.partialProfile();
            if (profile != null) {
                if (profile.name() != null) {
                    profileName = profile.name();
                }
                if (profile.id() != null) {
                    profileUuid = profile.id().toString();
                }
                Collection<Property> textures = profile.properties().get("textures");
                if (textures != null && !textures.isEmpty()) {
                    Property first = textures.iterator().next();
                    if (first != null && first.value() != null && !first.value().isEmpty()) {
                        textureB64 = first.value();
                        textureSha256 = sha256Hex(textureB64);
                        decodedJson = decodeBase64Safe(textureB64);
                        textureUrl = extractSkinUrl(decodedJson);
                    }
                }
            }
        }

        return new HeadMetadata(
                true,
                itemId,
                displayName,
                customId,
                customSummary,
                profileName,
                profileUuid,
                textureB64,
                decodedJson,
                textureUrl,
                textureSha256
        );
    }

    private boolean matchesSignature(
            ArmorStand stand,
            String itemId,
            boolean invisible,
            HeadMetadata meta,
            ModConfig.VerifiedSignature sig
    ) {
        if (sig.requireInvisible && !invisible) {
            return false;
        }
        String entityType = BuiltInRegistries.ENTITY_TYPE.getKey(stand.getType()).toString();
        if (!isBlank(sig.entityType) && !entityType.equalsIgnoreCase(sig.entityType.trim())) {
            return false;
        }
        if (!isBlank(sig.headItemId) && !itemId.equalsIgnoreCase(sig.headItemId.trim())) {
            return false;
        }

        boolean hasStrongConstraint = false;

        if (!isBlank(sig.textureSha256)) {
            hasStrongConstraint = true;
            if (!meta.textureSha256().equalsIgnoreCase(sig.textureSha256.trim())) {
                return false;
            }
        }
        if (!isBlank(sig.textureUrlContains)) {
            hasStrongConstraint = true;
            if (!meta.textureUrl().toLowerCase(Locale.ROOT)
                    .contains(sig.textureUrlContains.trim().toLowerCase(Locale.ROOT))) {
                return false;
            }
        }
        if (!isBlank(sig.customId)) {
            hasStrongConstraint = true;
            if (!meta.customId().equalsIgnoreCase(sig.customId.trim())) {
                return false;
            }
        }
        if (!isBlank(sig.displayNameContains)) {
            hasStrongConstraint = true;
            if (!meta.displayName().toLowerCase(Locale.ROOT)
                    .contains(sig.displayNameContains.trim().toLowerCase(Locale.ROOT))) {
                return false;
            }
        }

        return hasStrongConstraint;
    }

    private static String findCustomId(CompoundTag tag) {
        if (tag.contains("id")) {
            return tag.getStringOr("id", "");
        }
        if (tag.contains("ExtraAttributes")) {
            CompoundTag extra = tag.getCompoundOrEmpty("ExtraAttributes");
            if (extra.contains("id")) {
                return extra.getStringOr("id", "");
            }
        }
        return "";
    }

    private static String decodeBase64Safe(String value) {
        try {
            byte[] decoded = Base64.getDecoder().decode(value);
            return new String(decoded, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException ex) {
            return "";
        }
    }

    private static String extractSkinUrl(String json) {
        if (json == null || json.isEmpty()) {
            return "";
        }
        int marker = json.indexOf("\\"url\\"");
        if (marker < 0) return "";
        int colon = json.indexOf(':', marker);
        if (colon < 0) return "";
        int firstQuote = json.indexOf('"', colon + 1);
        if (firstQuote < 0) return "";
        int secondQuote = json.indexOf('"', firstQuote + 1);
        if (secondQuote < 0) return "";
        return json.substring(firstQuote + 1, secondQuote);
    }

    private static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException ex) {
            return "";
        }
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private static String truncate(String s, int max) {
        if (s == null || s.length() <= max) return s == null ? "" : s;
        return s.substring(0, max) + "...";
    }
}
`;

  const inspectorJava = `package dev.beachballpredictor.dev;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import dev.beachballpredictor.config.ModConfig;
import dev.beachballpredictor.detect.BeachBallDetector;
import net.minecraft.client.Minecraft;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.decoration.ArmorStand;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * Optional Development Inspector (disabled by default).
 * Performs its own entity bounding-box raycast up to 16 blocks so invisible and
 * marker armor stands (which vanilla crosshair targeting skips) can be inspected.
 */
public final class DevelopmentInspector {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();
    private static final double RAYCAST_RANGE = 16.0;

    private final BeachBallDetector detector;
    private String lastReportJson = "";

    public DevelopmentInspector(BeachBallDetector detector) {
        this.detector = detector;
    }

    public String inspectTargeted(Minecraft minecraft, ModConfig config, boolean autoCopy) {
        if (minecraft.level == null || minecraft.player == null) {
            return "No active level.";
        }

        Entity target = findLookedAtEntity(minecraft, RAYCAST_RANGE);
        if (target == null) {
            return "No entity under crosshair within 16 blocks. Try /bbp inspect nearest.";
        }

        String summary = buildReport(target, config);
        if (autoCopy) {
            minecraft.keyboardHandler.setClipboard(lastReportJson);
            return summary + " (copied JSON to clipboard)";
        }
        return summary + " — run /bbp copy to copy full JSON.";
    }

    public String inspectNearestHeadStand(Minecraft minecraft, ModConfig config) {
        if (minecraft.level == null || minecraft.player == null) {
            return "No active level.";
        }

        ArmorStand best = null;
        double bestDistSq = Double.MAX_VALUE;
        for (Entity entity : minecraft.level.entitiesForRendering()) {
            if (!(entity instanceof ArmorStand stand)) {
                continue;
            }
            ItemStack head = stand.getItemBySlot(EquipmentSlot.HEAD);
            if (head.isEmpty()) {
                continue;
            }
            double dSq = stand.distanceToSqr(minecraft.player);
            if (dSq < bestDistSq) {
                bestDistSq = dSq;
                best = stand;
            }
        }

        if (best == null) {
            return "No armor stand with head equipment found nearby.";
        }
        return buildReport(best, config) + " — run /bbp copy to copy full JSON.";
    }

    public String copyLastReport(Minecraft minecraft) {
        if (lastReportJson.isEmpty()) {
            return "No inspection report captured yet. Run /bbp inspect first.";
        }
        minecraft.keyboardHandler.setClipboard(lastReportJson);
        return "Copied entity report JSON to clipboard.";
    }

    public void clear() {
        lastReportJson = "";
    }

    private String buildReport(Entity entity, ModConfig config) {
        Map<String, Object> report = new LinkedHashMap<>();
        String typeId = BuiltInRegistries.ENTITY_TYPE.getKey(entity.getType()).toString();
        report.put("entityType", typeId);
        report.put("entityId", entity.getId());
        report.put("uuid", entity.getStringUUID());
        report.put("invisible", entity.isInvisible());
        report.put("hasCustomName", entity.hasCustomName());
        if (entity.getCustomName() != null) {
            report.put("customName", entity.getCustomName().getString());
        }

        Vec3 pos = entity.position();
        Vec3 prev = new Vec3(entity.xo, entity.yo, entity.zo);
        Vec3 vel = entity.getDeltaMovement();
        Vec3 obsDelta = pos.subtract(prev);

        report.put("position", vecMap(pos));
        report.put("previousPosition", vecMap(prev));
        report.put("reportedVelocity", vecMap(vel));
        report.put("observedDeltaPerTick", vecMap(obsDelta));

        if (entity instanceof ArmorStand stand) {
            report.put("isMarker", stand.isMarker());
            report.put("isSmall", stand.isSmall());
            report.put("hasNoGravity", stand.isNoGravity());
            report.put("headPitch", stand.getHeadPose().x());
            report.put("headYaw", stand.getHeadPose().y());
            BeachBallDetector.MatchResult match = detector.evaluate(stand, config);
            report.put("confirmedMatch", match.confirmedMatch());
            report.put("matchReason", match.reason());
        }

        ItemStack head = ItemStack.EMPTY;
        if (entity instanceof LivingEntity living) {
            head = living.getItemBySlot(EquipmentSlot.HEAD);
        }
        BeachBallDetector.HeadMetadata meta = detector.extractHeadMetadata(head);
        Map<String, Object> headMap = new LinkedHashMap<>();
        headMap.put("present", meta.hasHead());
        headMap.put("itemId", meta.itemId());
        headMap.put("displayName", meta.displayName());
        headMap.put("customId", meta.customId());
        headMap.put("customDataSummary", meta.rawCustomDataSummary());
        headMap.put("profileName", meta.profileName());
        headMap.put("profileUuid", meta.profileUuid());
        headMap.put("textureSha256", meta.textureSha256());
        headMap.put("textureUrl", meta.textureUrl());
        headMap.put("decodedTextureJson", meta.decodedTextureJson());
        headMap.put("textureBase64", meta.textureBase64());
        report.put("equippedHead", headMap);

        report.put("stillNeededToVerify", new String[] {
                "Confirm this entity is the actual airborne Year of the Seal beach ball",
                "Verify whether CUSTOM_DATA contains BOUNCY_BEACH_BALL on the airborne entity",
                "Add verified textureSha256 or textureUrlContains into config/beachballpredictor.json"
        });

        this.lastReportJson = GSON.toJson(report);

        String shortHash = meta.textureSha256().isEmpty()
                ? "none"
                : meta.textureSha256().substring(0, Math.min(12, meta.textureSha256().length()));
        return String.format(
                "Inspected %s id=%d invis=%s head=%s hash=%s customId=%s delta=(%.3f,%.3f,%.3f)",
                typeId,
                entity.getId(),
                entity.isInvisible(),
                meta.itemId(),
                shortHash,
                meta.customId().isEmpty() ? "none" : meta.customId(),
                obsDelta.x, obsDelta.y, obsDelta.z
        );
    }

    private Entity findLookedAtEntity(Minecraft minecraft, double maxDist) {
        Entity camera = minecraft.getCameraEntity();
        if (camera == null || minecraft.level == null) {
            return null;
        }
        Vec3 start = camera.getEyePosition();
        Vec3 look = camera.getViewVector(1.0f);
        Vec3 end = start.add(look.scale(maxDist));
        AABB searchBox = camera.getBoundingBox().expandTowards(look.scale(maxDist)).inflate(1.5);

        Entity bestEntity = null;
        double bestDistSq = maxDist * maxDist;

        for (Entity candidate : minecraft.level.entitiesForRendering()) {
            if (candidate == camera || !candidate.isAlive()) {
                continue;
            }
            if (!searchBox.intersects(candidate.getBoundingBox())) {
                continue;
            }
            AABB hitBox = candidate.getBoundingBox().inflate(0.35);
            Optional<Vec3> hit = hitBox.clip(start, end);
            if (hit.isPresent()) {
                double dSq = start.distanceToSqr(hit.get());
                if (dSq < bestDistSq) {
                    bestDistSq = dSq;
                    bestEntity = candidate;
                }
            } else if (hitBox.contains(start)) {
                bestEntity = candidate;
                bestDistSq = 0.0;
            }
        }
        return bestEntity;
    }

    private static Map<String, Double> vecMap(Vec3 v) {
        Map<String, Double> m = new LinkedHashMap<>();
        m.put("x", round4(v.x));
        m.put("y", round4(v.y));
        m.put("z", round4(v.z));
        return m;
    }

    private static double round4(double v) {
        return Math.round(v * 10000.0) / 10000.0;
    }
}
`;

  const diagnosticJava = `package dev.beachballpredictor.dev;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import dev.beachballpredictor.physics.BallMovementTracker;
import dev.beachballpredictor.physics.LandingPredictor;
import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.io.Writer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Optional accuracy recorder (disabled by default).
 * Captures observed samples, predicted landings, detected actual landings (on bounce/settle),
 * and horizontal prediction error in blocks for offline model refinement.
 */
public final class DiagnosticRecorder {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();
    private static final DateTimeFormatter FILE_TIME = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss")
            .withZone(ZoneOffset.UTC);
    private static final int MAX_OBSERVATIONS = 4000;

    private final List<Map<String, Object>> observations = new ArrayList<>();
    private final List<Map<String, Object>> landingComparisons = new ArrayList<>();
    private final Map<UUID, LandingPredictor.PredictionResult> lastValidPrediction = new HashMap<>();

    public void recordTick(
            UUID uuid,
            BallMovementTracker tracker,
            LandingPredictor.PredictionResult prediction,
            BallMovementTracker.UpdateEvent event,
            double x,
            double y,
            double z
    ) {
        if (observations.size() < MAX_OBSERVATIONS) {
            Map<String, Object> obs = new LinkedHashMap<>();
            obs.put("uuid", uuid.toString());
            obs.put("tick", tracker.getLastTick());
            obs.put("x", round4(x));
            obs.put("y", round4(y));
            obs.put("z", round4(z));
            obs.put("vx", round4(tracker.getVx()));
            obs.put("vy", round4(tracker.getVy()));
            obs.put("vz", round4(tracker.getVz()));
            obs.put("fittedGravity", round5(tracker.getEstimatedGravity()));
            obs.put("motionModel", tracker.getMotionModel().name());
            obs.put("event", event.name());
            if (prediction.valid) {
                obs.put("predX", round4(prediction.predictedX));
                obs.put("predY", round4(prediction.predictedY));
                obs.put("predZ", round4(prediction.predictedZ));
                obs.put("confidence", prediction.confidence.name());
            }
            observations.add(obs);
        }

        if (event == BallMovementTracker.UpdateEvent.BOUNCE_RESET
                || event == BallMovementTracker.UpdateEvent.SETTLED) {
            LandingPredictor.PredictionResult prev = lastValidPrediction.remove(uuid);
            if (prev != null && prev.valid) {
                double dx = x - prev.predictedX;
                double dz = z - prev.predictedZ;
                double horizError = Math.hypot(dx, dz);
                double vertError = Math.abs(y - prev.predictedY);

                Map<String, Object> cmp = new LinkedHashMap<>();
                cmp.put("uuid", uuid.toString());
                cmp.put("tick", tracker.getLastTick());
                cmp.put("event", event.name());
                cmp.put("predictedX", round4(prev.predictedX));
                cmp.put("predictedY", round4(prev.predictedY));
                cmp.put("predictedZ", round4(prev.predictedZ));
                cmp.put("actualX", round4(x));
                cmp.put("actualY", round4(y));
                cmp.put("actualZ", round4(z));
                cmp.put("horizontalErrorBlocks", round4(horizError));
                cmp.put("verticalErrorBlocks", round4(vertError));
                cmp.put("motionModel", prev.motionModel.name());
                cmp.put("confidence", prev.confidence.name());
                landingComparisons.add(cmp);
            }
        }

        if (prediction.valid) {
            lastValidPrediction.put(uuid, prediction);
        }
    }

    public Path exportToFile() throws IOException {
        Path dir = FabricLoader.getInstance()
                .getConfigDir()
                .resolve("beachballpredictor")
                .resolve("diagnostics");
        Files.createDirectories(dir);

        Path output = dir.resolve("diagnostic-" + FILE_TIME.format(Instant.now()) + ".json");
        double sumErr = 0.0;
        for (Map<String, Object> cmp : landingComparisons) {
            sumErr += ((Number) cmp.get("horizontalErrorBlocks")).doubleValue();
        }
        double meanErr = landingComparisons.isEmpty() ? 0.0 : sumErr / landingComparisons.size();

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("exportedAtUtc", Instant.now().toString());
        payload.put("observationCount", observations.size());
        payload.put("landingComparisonCount", landingComparisons.size());
        payload.put("meanHorizontalErrorBlocks", round4(meanErr));
        payload.put("landingComparisons", landingComparisons);
        payload.put("observations", observations);

        try (Writer writer = Files.newBufferedWriter(output)) {
            GSON.toJson(payload, writer);
        }
        return output;
    }

    public void clear() {
        observations.clear();
        landingComparisons.clear();
        lastValidPrediction.clear();
    }

    private static double round4(double v) {
        return Math.round(v * 10000.0) / 10000.0;
    }

    private static double round5(double v) {
        return Math.round(v * 100000.0) / 100000.0;
    }
}
`;

  return [
    {
      path: 'src/main/java/dev/beachballpredictor/detect/BeachBallDetector.java',
      language: 'java',
      category: 'Detection & Inspector',
      summary: '26.2+ ArmorStand, DataComponents.CUSTOM_DATA, ResolvableProfile, and SHA-256 texture detector.',
      content: detectorJava,
    },
    {
      path: 'src/main/java/dev/beachballpredictor/dev/DevelopmentInspector.java',
      language: 'java',
      category: 'Detection & Inspector',
      summary: '26.2+ raycast & nearest-candidate inspector for invisible armor stands with clipboard JSON export.',
      content: inspectorJava,
    },
    {
      path: 'src/main/java/dev/beachballpredictor/dev/DiagnosticRecorder.java',
      language: 'java',
      category: 'Detection & Inspector',
      summary: 'Optional accuracy logger comparing predicted vs. actual landing points in blocks.',
      content: diagnosticJava,
    },
  ];
}
