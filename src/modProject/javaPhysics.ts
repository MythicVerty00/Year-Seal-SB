import { ModFileEntry } from './types';

export function buildPhysicsJavaFiles(): ModFileEntry[] {
  const samplerJava = `package dev.beachballpredictor.physics;

/**
 * Pure-Java ground height query interface so prediction math stays decoupled from Minecraft.
 */
@FunctionalInterface
public interface GroundHeightSampler {
    /**
     * Returns the Y surface coordinate directly below (x, z) starting from startY down to minY.
     */
    double sampleGroundY(double x, double z, double startY, double minY);
}
`;

  const trackerJava = `package dev.beachballpredictor.physics;

import java.util.UUID;

/**
 * Tracks a single airborne beach ball's recent movement using a fixed-size ring buffer.
 * Handles irregular server position packets, duplicate interpolated frames, teleports,
 * and bounces without assuming vanilla Minecraft projectile gravity.
 *
 * Pure Java — zero Minecraft imports.
 */
public final class BallMovementTracker {
    public enum MotionModel {
        INSUFFICIENT_DATA,
        BALLISTIC_CONSTANT_G,
        DRAG_DAMPED,
        LINEAR_OR_CUSTOM,
        DISCONTINUOUS
    }

    public enum UpdateEvent {
        SAMPLE_RECORDED,
        DUPLICATE_IGNORED,
        BOUNCE_RESET,
        TELEPORT_RESET,
        SETTLED
    }

    private static final int CAPACITY = 24;
    private static final double MIN_CHANGE_EPS = 1.0e-4;
    private static final double TELEPORT_STEP_BLOCKS = 4.5;
    private static final double BOUNCE_UPWARD_DELTA = 0.08;
    private static final int SETTLED_TICKS_THRESHOLD = 6;

    private final UUID uuid;

    // Pre-allocated parallel arrays avoid per-tick garbage collection.
    private final long[] ticks = new long[CAPACITY];
    private final long[] timestampsMs = new long[CAPACITY];
    private final double[] xs = new double[CAPACITY];
    private final double[] ys = new double[CAPACITY];
    private final double[] zs = new double[CAPACITY];

    private int head = 0;
    private int count = 0;
    private long lastTick = 0L;
    private long lastMovementTick = 0L;
    private int stationaryTicks = 0;

    // Estimated kinematic state (units: blocks/tick, blocks/tick^2)
    private double lastX;
    private double lastY;
    private double lastZ;
    private double vx;
    private double vy;
    private double vz;
    private double estimatedGravity = -0.04; // Initial prior only, overwritten once fitted
    private double estimatedDrag = 0.0;
    private double fitResidual = 1.0;
    private MotionModel motionModel = MotionModel.INSUFFICIENT_DATA;

    public BallMovementTracker(UUID uuid) {
        this.uuid = uuid;
    }

    public UpdateEvent addSample(long tick, long timestampMs, double x, double y, double z) {
        if (count == 0) {
            push(tick, timestampMs, x, y, z);
            lastX = x;
            lastY = y;
            lastZ = z;
            lastTick = tick;
            lastMovementTick = tick;
            stationaryTicks = 0;
            return UpdateEvent.SAMPLE_RECORDED;
        }

        double dx = x - lastX;
        double dy = y - lastY;
        double dz = z - lastZ;
        double distSq = dx * dx + dy * dy + dz * dz;
        long dtTicks = Math.max(1L, tick - lastTick);
        lastTick = tick;

        // Ignore repeated positions sent between irregular Hypixel entity update packets.
        if (distSq < MIN_CHANGE_EPS * MIN_CHANGE_EPS) {
            stationaryTicks += (int) dtTicks;
            if (stationaryTicks >= SETTLED_TICKS_THRESHOLD) {
                motionModel = MotionModel.INSUFFICIENT_DATA;
                return UpdateEvent.SETTLED;
            }
            return UpdateEvent.DUPLICATE_IGNORED;
        }

        stationaryTicks = 0;
        double dist = Math.sqrt(distSq);

        // Teleportation guard: reset history on sudden huge displacement.
        if (dist > TELEPORT_STEP_BLOCKS * Math.max(1.0, dtTicks * 0.5)) {
            resetHistory(tick, timestampMs, x, y, z);
            motionModel = MotionModel.DISCONTINUOUS;
            return UpdateEvent.TELEPORT_RESET;
        }

        // Bounce / trajectory reversal guard: detect abrupt upward velocity jump or horizontal flip.
        long moveDt = Math.max(1L, tick - lastMovementTick);
        double instVx = dx / moveDt;
        double instVy = dy / moveDt;
        double instVz = dz / moveDt;

        boolean upwardBounce = count >= 3 && vy < -0.04 && instVy > BOUNCE_UPWARD_DELTA;
        boolean horizontalFlip = count >= 3 && ((vx * instVx + vz * instVz) < -0.025);

        if (upwardBounce || horizontalFlip) {
            // Keep the previous contact point as the first sample of the new arc when bouncing.
            double prevX = lastX;
            double prevY = lastY;
            double prevZ = lastZ;
            long prevTick = lastMovementTick;
            resetHistory(prevTick, timestampMs - moveDt * 50L, prevX, prevY, prevZ);
            push(tick, timestampMs, x, y, z);
            lastX = x;
            lastY = y;
            lastZ = z;
            lastMovementTick = tick;
            fitKinematics();
            return UpdateEvent.BOUNCE_RESET;
        }

        push(tick, timestampMs, x, y, z);
        lastX = x;
        lastY = y;
        lastZ = z;
        lastMovementTick = tick;
        fitKinematics();
        return UpdateEvent.SAMPLE_RECORDED;
    }

    private void resetHistory(long tick, long timestampMs, double x, double y, double z) {
        head = 0;
        count = 0;
        vx = 0.0;
        vy = 0.0;
        vz = 0.0;
        fitResidual = 1.0;
        motionModel = MotionModel.INSUFFICIENT_DATA;
        push(tick, timestampMs, x, y, z);
        lastX = x;
        lastY = y;
        lastZ = z;
        lastTick = tick;
        lastMovementTick = tick;
    }

    private void push(long tick, long timestampMs, double x, double y, double z) {
        ticks[head] = tick;
        timestampsMs[head] = timestampMs;
        xs[head] = x;
        ys[head] = y;
        zs[head] = z;
        head = (head + 1) % CAPACITY;
        if (count < CAPACITY) {
            count++;
        }
    }

    /**
     * Fits linear horizontal velocity (x(t), z(t)) and quadratic vertical trajectory
     * y(t) = a + b*t + c*t^2 over recent unique-position samples.
     * Evaluates residual error to classify the motion model without hardcoding gravity.
     */
    private void fitKinematics() {
        if (count < 3) {
            motionModel = MotionModel.INSUFFICIENT_DATA;
            fitResidual = 1.0;
            return;
        }

        // Fit over up to the last 10 distinct movement samples for responsiveness + stability.
        int n = Math.min(count, 10);
        int oldestIdx = (head - n + CAPACITY) % CAPACITY;
        double tEnd = ticks[(head - 1 + CAPACITY) % CAPACITY];

        // Shift time origin to tEnd so constant/linear terms represent current state (t = 0).
        double sum1 = n;
        double sumT = 0, sumT2 = 0, sumT3 = 0, sumT4 = 0;
        double sumX = 0, sumTX = 0;
        double sumZ = 0, sumTZ = 0;
        double sumY = 0, sumTY = 0, sumT2Y = 0;

        for (int i = 0; i < n; i++) {
            int idx = (oldestIdx + i) % CAPACITY;
            double dt = ticks[idx] - tEnd; // <= 0
            double dt2 = dt * dt;
            double dt3 = dt2 * dt;
            double dt4 = dt2 * dt2;
            sumT += dt;
            sumT2 += dt2;
            sumT3 += dt3;
            sumT4 += dt4;
            sumX += xs[idx];
            sumTX += dt * xs[idx];
            sumZ += zs[idx];
            sumTZ += dt * zs[idx];
            sumY += ys[idx];
            sumTY += dt * ys[idx];
            sumT2Y += dt2 * ys[idx];
        }

        // Linear least squares for x(t) and z(t)
        double denomLin = sum1 * sumT2 - sumT * sumT;
        if (Math.abs(denomLin) < 1e-6) {
            motionModel = MotionModel.INSUFFICIENT_DATA;
            return;
        }
        vx = (sum1 * sumTX - sumT * sumX) / denomLin;
        vz = (sum1 * sumTZ - sumT * sumZ) / denomLin;
        double xIntercept = (sumX - vx * sumT) / sum1;
        double zIntercept = (sumZ - vz * sumT) / sum1;

        // Quadratic least squares for y(t) = c0 + c1*t + c2*t^2 via 3x3 Cramer's rule.
        double det = det3(
                sum1, sumT, sumT2,
                sumT, sumT2, sumT3,
                sumT2, sumT3, sumT4
        );

        double c0 = ys[(head - 1 + CAPACITY) % CAPACITY];
        double c1 = (sum1 * sumTY - sumT * sumY) / denomLin;
        double c2 = 0.0;
        boolean quadSolved = false;

        if (n >= 4 && Math.abs(det) > 1e-5) {
            double detC0 = det3(
                    sumY, sumT, sumT2,
                    sumTY, sumT2, sumT3,
                    sumT2Y, sumT3, sumT4
            );
            double detC1 = det3(
                    sum1, sumY, sumT2,
                    sumT, sumTY, sumT3,
                    sumT2, sumT2Y, sumT4
            );
            double detC2 = det3(
                    sum1, sumT, sumY,
                    sumT, sumT2, sumTY,
                    sumT2, sumT3, sumT2Y
            );
            double candC0 = detC0 / det;
            double candC1 = detC1 / det;
            double candC2 = detC2 / det;
            double candG = 2.0 * candC2;

            // Only accept physically plausible downward gravity bounds.
            if (candG < -0.004 && candG > -0.25) {
                c0 = candC0;
                c1 = candC1;
                c2 = candC2;
                quadSolved = true;
            }
        }

        // Compute horizontal + vertical RMSE residual against the fitted model.
        double errSq = 0.0;
        for (int i = 0; i < n; i++) {
            int idx = (oldestIdx + i) % CAPACITY;
            double dt = ticks[idx] - tEnd;
            double ex = xs[idx] - (xIntercept + vx * dt);
            double ez = zs[idx] - (zIntercept + vz * dt);
            double ey = ys[idx] - (c0 + c1 * dt + c2 * dt * dt);
            errSq += ex * ex + ez * ez + ey * ey;
        }
        fitResidual = Math.sqrt(errSq / n);

        // Estimate simple horizontal drag if we have enough samples.
        estimatedDrag = estimateHorizontalDrag(oldestIdx, n);

        if (quadSolved) {
            vy = c1;
            estimatedGravity = 2.0 * c2;
            if (estimatedDrag > 0.015 && fitResidual > 0.04) {
                motionModel = MotionModel.DRAG_DAMPED;
            } else {
                motionModel = MotionModel.BALLISTIC_CONSTANT_G;
            }
        } else {
            vy = c1;
            if (n >= 4) {
                motionModel = MotionModel.LINEAR_OR_CUSTOM;
            } else {
                motionModel = MotionModel.INSUFFICIENT_DATA;
            }
        }
    }

    private double estimateHorizontalDrag(int oldestIdx, int n) {
        if (n < 6) {
            return 0.0;
        }
        int mid = oldestIdx;
        int endIdx = (head - 1 + CAPACITY) % CAPACITY;
        int midIdx = (oldestIdx + n / 2) % CAPACITY;
        int nextIdx = (oldestIdx + 1) % CAPACITY;
        int prevEndIdx = (endIdx - 1 + CAPACITY) % CAPACITY;

        double dt1 = Math.max(1.0, ticks[nextIdx] - ticks[mid]);
        double dt2 = Math.max(1.0, ticks[endIdx] - ticks[prevEndIdx]);
        double s1 = Math.hypot(xs[nextIdx] - xs[mid], zs[nextIdx] - zs[mid]) / dt1;
        double s2 = Math.hypot(xs[endIdx] - xs[prevEndIdx], zs[endIdx] - zs[prevEndIdx]) / dt2;
        double elapsed = Math.max(1.0, ticks[midIdx] - ticks[mid] + ticks[endIdx] - ticks[midIdx]);

        if (s1 > 0.05 && s2 < s1) {
            double perTickDecay = 1.0 - Math.pow(s2 / s1, 1.0 / elapsed);
            if (perTickDecay >= 0.0 && perTickDecay < 0.12) {
                return perTickDecay;
            }
        }
        return 0.0;
    }

    private static double det3(
            double a, double b, double c,
            double d, double e, double f,
            double g, double h, double i
    ) {
        return a * (e * i - f * h)
                - b * (d * i - f * g)
                + c * (d * h - e * g);
    }

    public UUID getUuid() { return uuid; }
    public int getSampleCount() { return count; }
    public long getLastTick() { return lastTick; }
    public int getStationaryTicks() { return stationaryTicks; }
    public double getLastX() { return lastX; }
    public double getLastY() { return lastY; }
    public double getLastZ() { return lastZ; }
    public double getVx() { return vx; }
    public double getVy() { return vy; }
    public double getVz() { return vz; }
    public double getEstimatedGravity() { return estimatedGravity; }
    public double getEstimatedDrag() { return estimatedDrag; }
    public double getFitResidual() { return fitResidual; }
    public MotionModel getMotionModel() { return motionModel; }
}
`;

  const predictorJava = `package dev.beachballpredictor.physics;

/**
 * Pure-Java landing position predictor.
 * Decoupled from Minecraft rendering and entities so it can be unit tested directly.
 *
 * Uses observed kinematics from BallMovementTracker rather than assuming vanilla
 * projectile constants, and steps forward while sampling actual ground heights so
 * uneven terrain (sand slopes, slabs, stairs) is handled cleanly.
 */
public final class LandingPredictor {
    public enum Confidence {
        NONE,
        LOW,
        MEDIUM,
        HIGH
    }

    public static final class PredictionResult {
        public static final PredictionResult INVALID = new PredictionResult(
                false, Confidence.NONE, 0, 0, 0, 0, 0,
                BallMovementTracker.MotionModel.INSUFFICIENT_DATA, 0, 1,
                new double[0]
        );

        public final boolean valid;
        public final Confidence confidence;
        public final double predictedX;
        public final double predictedY;
        public final double predictedZ;
        public final double estimatedTicksRemaining;
        public final double estimatedSecondsRemaining;
        public final BallMovementTracker.MotionModel motionModel;
        public final double fittedGravity;
        public final double fitResidual;
        /** Packed XYZ triplets for the predicted forward trajectory arc. */
        public final double[] arcPoints;

        public PredictionResult(
                boolean valid,
                Confidence confidence,
                double predictedX,
                double predictedY,
                double predictedZ,
                double estimatedTicksRemaining,
                double estimatedSecondsRemaining,
                BallMovementTracker.MotionModel motionModel,
                double fittedGravity,
                double fitResidual,
                double[] arcPoints
        ) {
            this.valid = valid;
            this.confidence = confidence;
            this.predictedX = predictedX;
            this.predictedY = predictedY;
            this.predictedZ = predictedZ;
            this.estimatedTicksRemaining = estimatedTicksRemaining;
            this.estimatedSecondsRemaining = estimatedSecondsRemaining;
            this.motionModel = motionModel;
            this.fittedGravity = fittedGravity;
            this.fitResidual = fitResidual;
            this.arcPoints = arcPoints;
        }
    }

    private static final double MAX_SIM_TICKS = 160.0; // 8 seconds max lookahead
    private static final double STEP_TICKS = 0.25;
    private static final int MAX_ARC_SAMPLES = 40;
    private static final double TICKS_PER_SECOND = 20.0;

    // Reusable scratch buffer avoids per-tick allocation.
    private final double[] scratchArc = new double[MAX_ARC_SAMPLES * 3];

    public PredictionResult predict(BallMovementTracker tracker, GroundHeightSampler groundSampler) {
        if (tracker.getSampleCount() < 4 || tracker.getStationaryTicks() >= 4) {
            return PredictionResult.INVALID;
        }

        BallMovementTracker.MotionModel model = tracker.getMotionModel();
        if (model == BallMovementTracker.MotionModel.INSUFFICIENT_DATA
                || model == BallMovementTracker.MotionModel.DISCONTINUOUS) {
            return PredictionResult.INVALID;
        }

        double x = tracker.getLastX();
        double y = tracker.getLastY();
        double z = tracker.getLastZ();
        double vx = tracker.getVx();
        double vy = tracker.getVy();
        double vz = tracker.getVz();

        // If already resting on ground with near-zero vertical velocity, hide marker.
        double startGround = groundSampler.sampleGroundY(x, z, y + 0.5, y - 4.0);
        if (y - startGround < 0.08 && Math.abs(vy) < 0.05) {
            return PredictionResult.INVALID;
        }

        double g = (model == BallMovementTracker.MotionModel.LINEAR_OR_CUSTOM)
                ? -0.04 // Conservative fallback flagged as LOW confidence
                : tracker.getEstimatedGravity();
        double dragFactor = (model == BallMovementTracker.MotionModel.DRAG_DAMPED)
                ? Math.pow(1.0 - tracker.getEstimatedDrag(), STEP_TICKS)
                : 1.0;

        int arcCount = 0;
        scratchArc[0] = x;
        scratchArc[1] = y;
        scratchArc[2] = z;
        arcCount = 1;

        double t = 0.0;
        double prevX = x, prevY = y, prevZ = z;
        double minSearchY = startGround - 24.0;
        int strideCounter = 0;

        while (t < MAX_SIM_TICKS) {
            double nextVx = vx * dragFactor;
            double nextVz = vz * dragFactor;
            double nextVy = (vy + g * STEP_TICKS) * dragFactor;
            double nextX = x + (vx + nextVx) * 0.5 * STEP_TICKS;
            double nextY = y + (vy + nextVy) * 0.5 * STEP_TICKS;
            double nextZ = z + (vz + nextVz) * 0.5 * STEP_TICKS;
            double nextT = t + STEP_TICKS;

            double groundY = groundSampler.sampleGroundY(nextX, nextZ, Math.max(y, nextY) + 1.0, minSearchY);
            if (nextY <= groundY && nextVy <= 0.0) {
                // Linearly interpolate exact crossing fraction within this step.
                double denom = (y - nextY);
                double frac = denom > 1e-6 ? clamp((y - groundY) / denom, 0.0, 1.0) : 1.0;
                double landX = prevX + (nextX - prevX) * frac;
                double landZ = prevZ + (nextZ - prevZ) * frac;
                double landY = groundSampler.sampleGroundY(landX, landZ, Math.max(y, groundY) + 1.0, minSearchY);
                double landT = t + STEP_TICKS * frac;

                if (arcCount < MAX_ARC_SAMPLES) {
                    scratchArc[arcCount * 3] = landX;
                    scratchArc[arcCount * 3 + 1] = landY;
                    scratchArc[arcCount * 3 + 2] = landZ;
                    arcCount++;
                } else {
                    scratchArc[(MAX_ARC_SAMPLES - 1) * 3] = landX;
                    scratchArc[(MAX_ARC_SAMPLES - 1) * 3 + 1] = landY;
                    scratchArc[(MAX_ARC_SAMPLES - 1) * 3 + 2] = landZ;
                }

                double[] arcCopy = new double[arcCount * 3];
                System.arraycopy(scratchArc, 0, arcCopy, 0, arcCopy.length);

                Confidence confidence = computeConfidence(tracker, model, landT);
                return new PredictionResult(
                        true,
                        confidence,
                        landX,
                        landY,
                        landZ,
                        landT,
                        landT / TICKS_PER_SECOND,
                        model,
                        g,
                        tracker.getFitResidual(),
                        arcCopy
                );
            }

            strideCounter++;
            if (strideCounter % 4 == 0 && arcCount < MAX_ARC_SAMPLES - 1) {
                scratchArc[arcCount * 3] = nextX;
                scratchArc[arcCount * 3 + 1] = nextY;
                scratchArc[arcCount * 3 + 2] = nextZ;
                arcCount++;
            }

            prevX = x;
            prevY = y;
            prevZ = z;
            x = nextX;
            y = nextY;
            z = nextZ;
            vx = nextVx;
            vy = nextVy;
            vz = nextVz;
            t = nextT;
        }

        return PredictionResult.INVALID;
    }

    private Confidence computeConfidence(
            BallMovementTracker tracker,
            BallMovementTracker.MotionModel model,
            double ticksRemaining
    ) {
        if (model == BallMovementTracker.MotionModel.LINEAR_OR_CUSTOM) {
            return Confidence.LOW;
        }
        int samples = tracker.getSampleCount();
        double residual = tracker.getFitResidual();

        if (samples >= 7 && residual < 0.045 && ticksRemaining < 90.0) {
            return Confidence.HIGH;
        }
        if (samples >= 5 && residual < 0.14) {
            return Confidence.MEDIUM;
        }
        return Confidence.LOW;
    }

    private static double clamp(double v, double min, double max) {
        return Math.max(min, Math.min(max, v));
    }
}
`;

  const unitTestJava = `package dev.beachballpredictor.physics;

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
`;

  return [
    {
      path: 'src/main/java/dev/beachballpredictor/physics/GroundHeightSampler.java',
      language: 'java',
      category: 'Tracking & Physics',
      summary: 'Pure-Java ground height interface decoupling prediction math from Minecraft world state.',
      content: samplerJava,
    },
    {
      path: 'src/main/java/dev/beachballpredictor/physics/BallMovementTracker.java',
      language: 'java',
      category: 'Tracking & Physics',
      summary: 'Ring-buffer movement tracker fitting custom gravity/drag and resetting on bounces or teleports.',
      content: trackerJava,
    },
    {
      path: 'src/main/java/dev/beachballpredictor/physics/LandingPredictor.java',
      language: 'java',
      category: 'Tracking & Physics',
      summary: 'Pure-Java ballistic & drag-damped landing solver with confidence classification.',
      content: predictorJava,
    },
    {
      path: 'src/test/java/dev/beachballpredictor/physics/LandingPredictorTest.java',
      language: 'java',
      category: 'Tests & Docs',
      summary: 'JUnit 5 tests covering custom gravity, low samples, bounce/teleport resets, and uneven ground.',
      content: unitTestJava,
    },
  ];
}
