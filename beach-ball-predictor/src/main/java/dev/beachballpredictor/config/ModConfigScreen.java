package dev.beachballpredictor.config;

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
