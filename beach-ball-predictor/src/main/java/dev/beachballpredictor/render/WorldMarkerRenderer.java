package dev.beachballpredictor.render;

import dev.beachballpredictor.config.ModConfig;
import dev.beachballpredictor.physics.LandingPredictor;
import net.minecraft.gizmos.Gizmos;
import net.minecraft.gizmos.TextGizmo;
import net.minecraft.world.phys.Vec3;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Renders the ground landing ring, optional center pin, optional trajectory arc,
 * and optional estimated time-to-landing label using Minecraft 26.2+'s built-in
 * Gizmos API inside LevelRenderEvents.BEFORE_GIZMOS.
 *
 * Zero raw OpenGL calls — stays compatible with both OpenGL and optional Vulkan backends.
 */
public final class WorldMarkerRenderer {
    private static final int CIRCLE_SEGMENTS = 36;
    private static final double Y_OFFSET = 0.035;

    private static final class SmoothPoint {
        double x, y, z;
        boolean initialized;
    }

    private final Map<UUID, SmoothPoint> smoothPositions = new HashMap<>();
    private long lastFrameNanos = System.nanoTime();

    public void render(
            ModConfig config,
            Map<UUID, LandingPredictor.PredictionResult> predictions
    ) {
        if (predictions.isEmpty()) {
            return;
        }

        long now = System.nanoTime();
        double dtSec = Math.min(0.1, Math.max(0.001, (now - lastFrameNanos) * 1.0e-9));
        lastFrameNanos = now;
        double smoothAlpha = 1.0 - Math.exp(-16.0 * dtSec);

        int markerRgb = config.parseMarkerColorRgb();
        int arcRgb = config.parseArcColorRgb();

        for (Map.Entry<UUID, LandingPredictor.PredictionResult> entry : predictions.entrySet()) {
            UUID uuid = entry.getKey();
            LandingPredictor.PredictionResult pred = entry.getValue();
            if (!pred.valid) {
                continue;
            }

            boolean lowConf = pred.confidence == LandingPredictor.Confidence.LOW;
            if (lowConf && config.lowConfidenceMode == ModConfig.LowConfidenceMode.HIDE) {
                continue;
            }

            int markerAlpha = clampAlpha(config.markerOpacity * (lowConf ? 0.45 : 1.0));
            int arcAlpha = clampAlpha(config.arcOpacity * (lowConf ? 0.40 : 1.0));
            int markerArgb = (markerAlpha << 24) | markerRgb;
            int arcArgb = (arcAlpha << 24) | arcRgb;

            SmoothPoint sp = smoothPositions.computeIfAbsent(uuid, ignored -> new SmoothPoint());
            if (!sp.initialized) {
                sp.x = pred.predictedX;
                sp.y = pred.predictedY;
                sp.z = pred.predictedZ;
                sp.initialized = true;
            } else {
                sp.x += (pred.predictedX - sp.x) * smoothAlpha;
                sp.y += (pred.predictedY - sp.y) * smoothAlpha;
                sp.z += (pred.predictedZ - sp.z) * smoothAlpha;
            }

            if (config.landingMarkerEnabled) {
                drawLandingCircle(sp.x, sp.y + Y_OFFSET, sp.z, config.markerRadius, markerArgb, lowConf);
                if (config.verticalPinEnabled) {
                    drawVerticalPin(sp.x, sp.y + Y_OFFSET, sp.z, markerArgb);
                }
            }

            if (config.trajectoryArcEnabled && pred.arcPoints.length >= 6) {
                drawTrajectoryArc(pred.arcPoints, arcArgb);
            }

            if (config.landingTimeEnabled) {
                String label = String.format(Locale.ROOT, "~%.1fs%s",
                        Math.max(0.0, pred.estimatedSecondsRemaining),
                        lowConf ? " (?)" : "");
                int textArgb = lowConf ? 0xCCCBD5E1 : 0xFFFFFFFF;
                Gizmos.billboardText(
                        label,
                        new Vec3(sp.x, sp.y + 0.85, sp.z),
                        TextGizmo.Style.forColorAndCentered(textArgb)
                );
            }
        }
    }

    private void drawLandingCircle(
            double cx,
            double cy,
            double cz,
            double radius,
            int argb,
            boolean dashed
    ) {
        double step = (Math.PI * 2.0) / CIRCLE_SEGMENTS;
        for (int i = 0; i < CIRCLE_SEGMENTS; i++) {
            // Dashed ring communicates lower confidence visually without color alone.
            if (dashed && (i % 2 == 1)) {
                continue;
            }
            double a0 = i * step;
            double a1 = (i + 1) * step;
            Vec3 p0 = new Vec3(cx + Math.cos(a0) * radius, cy, cz + Math.sin(a0) * radius);
            Vec3 p1 = new Vec3(cx + Math.cos(a1) * radius, cy, cz + Math.sin(a1) * radius);
            Gizmos.line(p0, p1, argb, 2.0f);
        }
    }

    private void drawVerticalPin(double cx, double cy, double cz, int argb) {
        Vec3 base = new Vec3(cx, cy, cz);
        Vec3 top = new Vec3(cx, cy + 0.65, cz);
        Gizmos.line(base, top, argb, 2.0f);
        Gizmos.line(new Vec3(cx - 0.12, cy, cz), new Vec3(cx + 0.12, cy, cz), argb, 1.5f);
        Gizmos.line(new Vec3(cx, cy, cz - 0.12), new Vec3(cx, cy, cz + 0.12), argb, 1.5f);
    }

    private void drawTrajectoryArc(double[] points, int argb) {
        for (int i = 0; i + 5 < points.length; i += 3) {
            Vec3 p0 = new Vec3(points[i], points[i + 1], points[i + 2]);
            Vec3 p1 = new Vec3(points[i + 3], points[i + 4], points[i + 5]);
            Gizmos.line(p0, p1, argb, 1.8f);
        }
    }

    private static int clampAlpha(double alpha) {
        int val = (int) Math.round(alpha * 255.0);
        return Math.max(16, Math.min(255, val));
    }

    public void removeSmoothState(UUID uuid) {
        smoothPositions.remove(uuid);
    }

    public void clearSmoothState() {
        smoothPositions.clear();
    }
}
