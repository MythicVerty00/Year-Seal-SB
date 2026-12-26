package dev.beachballpredictor.dev;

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
