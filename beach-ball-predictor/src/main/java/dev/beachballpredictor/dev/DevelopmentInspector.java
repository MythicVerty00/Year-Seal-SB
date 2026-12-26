package dev.beachballpredictor.dev;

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
