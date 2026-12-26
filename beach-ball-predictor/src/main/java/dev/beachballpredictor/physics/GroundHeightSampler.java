package dev.beachballpredictor.physics;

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
