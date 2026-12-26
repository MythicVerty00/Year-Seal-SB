package dev.beachballpredictor.physics;

import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Standalone unit tests for BallMovementTracker and LandingPredictor.
 * Verifies pure-Java prediction math independently of Minecraft.
 */
class LandingPredictorTest {

    @Test
    void predictsFlatGroundBallisticArcWithCustomGravity() {
        BallMovementTracker tracker = new BallMovementTracker(UUID.randomUUID());
        LandingPredictor predictor = new LandingPredictor();
        GroundHeightSampler flatGround = (x, z, startY, minY) -> 64.0;

        double g = -0.05; // Non-vanilla server gravity
        double x = 0.0, y = 65.0, z = 0.0;
        double vx = 0.22, vy = 0.58, vz = 0.10;

        for (int t = 0; t < 10; t++) {
            tracker.addSample(t, t * 50L, x, y, z);
            x += vx;
            y += vy + 0.5 * g;
            z += vz;
            vy += g;
        }

        LandingPredictor.PredictionResult res = predictor.predict(tracker, flatGround);
        assertTrue(res.valid, "Expected a valid prediction after 10 clean samples");
        assertEquals(64.0, res.predictedY, 0.05);
        assertEquals(g, res.fittedGravity, 0.01);
        assertTrue(res.predictedX > x, "Ball should continue moving forward in X");
        assertEquals(LandingPredictor.Confidence.HIGH, res.confidence);
    }

    @Test
    void suppressesPredictionWithInsufficientSamples() {
        BallMovementTracker tracker = new BallMovementTracker(UUID.randomUUID());
        LandingPredictor predictor = new LandingPredictor();
        GroundHeightSampler flatGround = (x, z, startY, minY) -> 64.0;

        tracker.addSample(0, 0L, 0.0, 66.0, 0.0);
        tracker.addSample(1, 50L, 0.2, 66.3, 0.0);

        LandingPredictor.PredictionResult res = predictor.predict(tracker, flatGround);
        assertFalse(res.valid, "Should not emit misleading predictions with < 4 samples");
    }

    @Test
    void resetsHistoryOnBounceAndTeleport() {
        BallMovementTracker tracker = new BallMovementTracker(UUID.randomUUID());

        // Descending arc
        tracker.addSample(0, 0L, 0.0, 68.0, 0.0);
        tracker.addSample(1, 50L, 0.1, 67.5, 0.0);
        tracker.addSample(2, 100L, 0.2, 66.8, 0.0);
        tracker.addSample(3, 150L, 0.3, 65.9, 0.0);
        tracker.addSample(4, 200L, 0.4, 64.2, 0.0);

        // Sudden upward bounce
        BallMovementTracker.UpdateEvent bounceEvent = tracker.addSample(5, 250L, 0.5, 65.1, 0.0);
        assertEquals(BallMovementTracker.UpdateEvent.BOUNCE_RESET, bounceEvent);

        // Sudden teleport > 4.5 blocks
        BallMovementTracker.UpdateEvent tpEvent = tracker.addSample(6, 300L, 25.0, 70.0, 12.0);
        assertEquals(BallMovementTracker.UpdateEvent.TELEPORT_RESET, tpEvent);
    }

    @Test
    void accountsForElevatedPlatformGroundHeight() {
        BallMovementTracker tracker = new BallMovementTracker(UUID.randomUUID());
        LandingPredictor predictor = new LandingPredictor();
        GroundHeightSampler steppedGround = (x, z, startY, minY) -> x >= 2.0 ? 66.5 : 64.0;

        double g = -0.05;
        double x = 0.0, y = 67.0, z = 0.0;
        double vx = 0.20, vy = 0.45, vz = 0.0;
        for (int t = 0; t < 8; t++) {
            tracker.addSample(t, t * 50L, x, y, z);
            x += vx;
            y += vy + 0.5 * g;
            vy += g;
        }

        LandingPredictor.PredictionResult res = predictor.predict(tracker, steppedGround);
        assertTrue(res.valid);
        assertEquals(66.5, res.predictedY, 0.08, "Landing Y should match elevated terrace height");
    }

    @Test
    void ignoresDuplicateSamplesFromIrregularUpdates() {
        BallMovementTracker tracker = new BallMovementTracker(UUID.randomUUID());

        tracker.addSample(0, 0L, 0.0, 66.0, 0.0);
        assertEquals(BallMovementTracker.UpdateEvent.DUPLICATE_IGNORED,
                tracker.addSample(1, 50L, 0.0, 66.0, 0.0));
        assertEquals(BallMovementTracker.UpdateEvent.SAMPLE_RECORDED,
                tracker.addSample(2, 100L, 0.3, 66.7, 0.1));
    }
}
