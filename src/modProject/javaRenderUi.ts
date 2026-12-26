import { ModFileEntry } from './types';

export function buildRenderAndUiJavaFiles(): ModFileEntry[] {
  const rendererJava = `package dev.beachballpredictor.render;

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
`;

  const configScreenJava = `package dev.beachballpredictor.config;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

import java.util.Locale;

/**
 * Dependency-free settings screen built purely with vanilla Minecraft 26.2+ widgets.
 * No Cloth Config or ModMenu required.
 */
public final class ModConfigScreen extends Screen {
    private final Screen parent;
    private final ModConfig config;
    private final Runnable onSave;

    private EditBox markerColorField;
    private EditBox arcColorField;

    public ModConfigScreen(Screen parent, ModConfig config, Runnable onSave) {
        super(Component.literal("Beach Ball Predictor Settings"));
        this.parent = parent;
        this.config = config;
        this.onSave = onSave;
    }

    @Override
    protected void init() {
        int centerX = this.width / 2;
        int colLeft = centerX - 155;
        int colRight = centerX + 5;
        int y = 40;
        int rowH = 24;

        addRenderableWidget(Button.builder(toggleText("Predictor", config.enabled), btn -> {
            config.enabled = !config.enabled;
            btn.setMessage(toggleText("Predictor", config.enabled));
        }).bounds(colLeft, y, 150, 20).build());

        addRenderableWidget(Button.builder(toggleText("Landing Circle", config.landingMarkerEnabled), btn -> {
            config.landingMarkerEnabled = !config.landingMarkerEnabled;
            btn.setMessage(toggleText("Landing Circle", config.landingMarkerEnabled));
        }).bounds(colRight, y, 150, 20).build());
        y += rowH;

        addRenderableWidget(Button.builder(toggleText("Center Pin", config.verticalPinEnabled), btn -> {
            config.verticalPinEnabled = !config.verticalPinEnabled;
            btn.setMessage(toggleText("Center Pin", config.verticalPinEnabled));
        }).bounds(colLeft, y, 150, 20).build());

        addRenderableWidget(Button.builder(toggleText("Trajectory Arc", config.trajectoryArcEnabled), btn -> {
            config.trajectoryArcEnabled = !config.trajectoryArcEnabled;
            btn.setMessage(toggleText("Trajectory Arc", config.trajectoryArcEnabled));
        }).bounds(colRight, y, 150, 20).build());
        y += rowH;

        addRenderableWidget(Button.builder(toggleText("Est. Landing Time", config.landingTimeEnabled), btn -> {
            config.landingTimeEnabled = !config.landingTimeEnabled;
            btn.setMessage(toggleText("Est. Landing Time", config.landingTimeEnabled));
        }).bounds(colLeft, y, 150, 20).build());

        addRenderableWidget(Button.builder(
                Component.literal("Low Conf: " + config.lowConfidenceMode.name()),
                btn -> {
                    config.lowConfidenceMode = (config.lowConfidenceMode == ModConfig.LowConfidenceMode.HIDE)
                            ? ModConfig.LowConfidenceMode.MUTED
                            : ModConfig.LowConfidenceMode.HIDE;
                    btn.setMessage(Component.literal("Low Conf: " + config.lowConfidenceMode.name()));
                }
        ).bounds(colRight, y, 150, 20).build());
        y += rowH;

        addRenderableWidget(Button.builder(
                Component.literal(String.format(Locale.ROOT, "Radius: %.2fb", config.markerRadius)),
                btn -> {
                    config.markerRadius = config.markerRadius >= 2.0 ? 0.50 : config.markerRadius + 0.25;
                    btn.setMessage(Component.literal(String.format(Locale.ROOT, "Radius: %.2fb", config.markerRadius)));
                }
        ).bounds(colLeft, y, 150, 20).build());

        addRenderableWidget(Button.builder(
                Component.literal(String.format(Locale.ROOT, "Marker Alpha: %.0f%%", config.markerOpacity * 100)),
                btn -> {
                    config.markerOpacity = config.markerOpacity >= 0.95 ? 0.25 : config.markerOpacity + 0.15;
                    btn.setMessage(Component.literal(String.format(Locale.ROOT, "Marker Alpha: %.0f%%", config.markerOpacity * 100)));
                }
        ).bounds(colRight, y, 150, 20).build());
        y += rowH;

        addRenderableWidget(Button.builder(
                Component.literal(String.format(Locale.ROOT, "Arc Alpha: %.0f%%", config.arcOpacity * 100)),
                btn -> {
                    config.arcOpacity = config.arcOpacity >= 0.95 ? 0.25 : config.arcOpacity + 0.15;
                    btn.setMessage(Component.literal(String.format(Locale.ROOT, "Arc Alpha: %.0f%%", config.arcOpacity * 100)));
                }
        ).bounds(colLeft, y, 150, 20).build());

        addRenderableWidget(Button.builder(
                Component.literal("Area: " + config.areaFilterMode.name()),
                btn -> {
                    config.areaFilterMode = (config.areaFilterMode == ModConfig.AreaFilterMode.MANUAL)
                            ? ModConfig.AreaFilterMode.SCOREBOARD_KEYWORDS
                            : ModConfig.AreaFilterMode.MANUAL;
                    btn.setMessage(Component.literal("Area: " + config.areaFilterMode.name()));
                }
        ).bounds(colRight, y, 150, 20).build());
        y += rowH + 6;

        markerColorField = new EditBox(this.font, colLeft, y + 10, 150, 18, Component.literal("Marker Hex"));
        markerColorField.setMaxLength(7);
        markerColorField.setValue(config.markerColorHex);
        addRenderableWidget(markerColorField);

        arcColorField = new EditBox(this.font, colRight, y + 10, 150, 18, Component.literal("Arc Hex"));
        arcColorField.setMaxLength(7);
        arcColorField.setValue(config.arcColorHex);
        addRenderableWidget(arcColorField);
        y += 38;

        addRenderableWidget(Button.builder(toggleText("Dev Mode", config.developmentMode), btn -> {
            config.developmentMode = !config.developmentMode;
            if (!config.developmentMode) {
                config.diagnosticRecordingEnabled = false;
                config.allowUnverifiedCandidatesInDev = false;
            }
            btn.setMessage(toggleText("Dev Mode", config.developmentMode));
        }).bounds(colLeft, y, 150, 20).build());

        addRenderableWidget(Button.builder(toggleText("Diag Recording", config.diagnosticRecordingEnabled), btn -> {
            if (config.developmentMode) {
                config.diagnosticRecordingEnabled = !config.diagnosticRecordingEnabled;
            }
            btn.setMessage(toggleText("Diag Recording", config.diagnosticRecordingEnabled));
        }).bounds(colRight, y, 150, 20).build());
        y += rowH + 10;

        addRenderableWidget(Button.builder(Component.literal("Save & Close"), btn -> saveAndClose())
                .bounds(colLeft, y, 150, 20).build());

        addRenderableWidget(Button.builder(Component.literal("Cancel"), btn -> onClose())
                .bounds(colRight, y, 150, 20).build());
    }

    private void saveAndClose() {
        String markerHex = markerColorField.getValue().trim();
        String arcHex = arcColorField.getValue().trim();
        if (ModConfig.isValidHex(markerHex)) {
            config.markerColorHex = markerHex.startsWith("#") ? markerHex : "#" + markerHex;
        }
        if (ModConfig.isValidHex(arcHex)) {
            config.arcColorHex = arcHex.startsWith("#") ? arcHex : "#" + arcHex;
        }
        config.save();
        if (onSave != null) {
            onSave.run();
        }
        onClose();
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float delta) {
        super.extractRenderState(graphics, mouseX, mouseY, delta);
        int centerX = this.width / 2;
        graphics.centeredText(this.font, this.title, centerX, 16, 0xFFFFFFFF);
        graphics.text(this.font, "Marker Color (Hex)", centerX - 155, 165, 0xFFB8C2CC, true);
        graphics.text(this.font, "Arc Color (Hex)", centerX + 5, 165, 0xFFB8C2CC, true);

        String sigNote = "Verified signatures: " + config.verifiedSignatures.size()
                + " | Keybinds: B toggle, O settings, I inspect";
        graphics.centeredText(this.font, sigNote, centerX, this.height - 20, 0xFF94A3B8);
    }

    @Override
    public void onClose() {
        if (this.minecraft != null) {
            this.minecraft.setScreen(this.parent);
        }
    }

    private static Component toggleText(String label, boolean value) {
        return Component.literal(label + ": " + (value ? "ON" : "OFF"));
    }
}
`;

  return [
    {
      path: 'src/main/java/dev/beachballpredictor/render/WorldMarkerRenderer.java',
      language: 'java',
      category: 'Rendering & UI',
      summary: '26.2+ Gizmos API renderer (OpenGL & Vulkan safe) with ring, pin, arc, and ~t billboard text.',
      content: rendererJava,
    },
    {
      path: 'src/main/java/dev/beachballpredictor/config/ModConfigScreen.java',
      language: 'java',
      category: 'Rendering & UI',
      summary: 'Zero-dependency vanilla 26.2+ settings screen (GuiGraphics, Button, EditBox).',
      content: configScreenJava,
    },
  ];
}
