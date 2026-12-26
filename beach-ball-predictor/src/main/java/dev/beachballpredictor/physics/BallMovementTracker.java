package dev.beachballpredictor.physics;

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
