package dev.beachballpredictor.config;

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
    public String markerColorHex = "#0D9488";
    public double markerRadius = 1.00;
    public double markerOpacity = 0.85;
    public boolean verticalPinEnabled = true;

    // Trajectory arc & ETA
    public boolean trajectoryArcEnabled = true;
    public String arcColorHex = "#38BDF8";
    public double arcOpacity = 0.70;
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
            markerColorHex = "#0D9488";
        }
        if (arcColorHex == null || !isValidHex(arcColorHex)) {
            arcColorHex = "#38BDF8";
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
