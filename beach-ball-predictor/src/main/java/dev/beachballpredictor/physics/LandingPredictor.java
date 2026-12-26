package dev.beachballpredictor.physics;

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
