package dev.beachballpredictor.detect;

import dev.beachballpredictor.config.ModConfig;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import net.minecraft.world.scores.DisplaySlot;
import net.minecraft.world.scores.Objective;
import net.minecraft.world.scores.PlayerScoreEntry;
import net.minecraft.world.scores.PlayerTeam;
import net.minecraft.world.scores.Scoreboard;

import java.util.Locale;

/**
 * Checks whether automatic tracking is allowed in the current area.
 *
 * Defaults to MANUAL mode so no unverified Hypixel SkyBlock area string is invented.
 * Players can optionally switch to SCOREBOARD_KEYWORDS after verifying the exact
 * sidebar text displayed during Year of the Seal.
 */
public final class AreaDetector {
    private long lastCheckTick = -100L;
    private boolean cachedInArea = true;

    public boolean isTrackingAllowed(Minecraft minecraft, ModConfig config, long clientTick) {
        if (!config.enabled) {
            return false;
        }
        if (config.areaFilterMode == ModConfig.AreaFilterMode.MANUAL) {
            return true;
        }
        if (config.eventAreaKeywords.isEmpty()) {
            return true;
        }
        if (clientTick - lastCheckTick < 20L) {
            return cachedInArea;
        }
        lastCheckTick = clientTick;
        cachedInArea = matchesSidebarKeywords(minecraft, config);
        return cachedInArea;
    }

    public void reset() {
        lastCheckTick = -100L;
        cachedInArea = true;
    }

    private boolean matchesSidebarKeywords(Minecraft minecraft, ModConfig config) {
        if (minecraft.level == null) {
            return false;
        }
        Scoreboard scoreboard = minecraft.level.getScoreboard();
        Objective sidebar = scoreboard.getDisplayObjective(DisplaySlot.SIDEBAR);
        if (sidebar == null) {
            return false;
        }

        StringBuilder sb = new StringBuilder();
        sb.append(stripFormatting(sidebar.getDisplayName().getString())).append('\n');

        for (PlayerScoreEntry entry : scoreboard.listPlayerScores(sidebar)) {
            if (entry.isHidden()) {
                continue;
            }
            String owner = entry.owner();
            PlayerTeam team = scoreboard.getPlayersTeam(owner);
            Component formatted = PlayerTeam.formatNameForTeam(team, Component.literal(owner));
            sb.append(stripFormatting(formatted.getString())).append('\n');
        }

        String lower = sb.toString().toLowerCase(Locale.ROOT);
        for (String keyword : config.eventAreaKeywords) {
            if (keyword != null && !keyword.isBlank()) {
                if (lower.contains(keyword.trim().toLowerCase(Locale.ROOT))) {
                    return true;
                }
            }
        }
        return false;
    }

    private static String stripFormatting(String input) {
        if (input == null || input.isEmpty()) {
            return "";
        }
        StringBuilder out = new StringBuilder(input.length());
        for (int i = 0; i < input.length(); i++) {
            char c = input.charAt(i);
            if (c == '\u00A7' && i + 1 < input.length()) {
                i++;
                continue;
            }
            out.append(c);
        }
        return out.toString();
    }
}
