package dev.beachballpredictor.detect;

import com.mojang.authlib.GameProfile;
import com.mojang.authlib.properties.Property;
import dev.beachballpredictor.config.ModConfig;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.decoration.ArmorStand;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.component.CustomData;
import net.minecraft.world.item.component.ResolvableProfile;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.Collection;
import java.util.HexFormat;
import java.util.Locale;

/**
 * Identifies candidate airborne beach ball entities (Minecraft 26.2+ unobfuscated).
 *
 * Preliminary note (NOT yet verified in-game):
 * - Inventory item may be a custom-textured player head with SkyBlock ID BOUNCY_BEACH_BALL.
 * - Airborne entity is reportedly an invisible ArmorStand wearing that head.
 *
 * Therefore, this detector NEVER assumes an unverified texture hash or custom ID.
 * Confirmed matches occur ONLY against entries explicitly added to
 * config.verifiedSignatures after inspecting an actual ball in-game.
 */
public final class BeachBallDetector {

    public record HeadMetadata(
            boolean hasHead,
            String itemId,
            String displayName,
            String customId,
            String rawCustomDataSummary,
            String profileName,
            String profileUuid,
            String textureBase64,
            String decodedTextureJson,
            String textureUrl,
            String textureSha256
    ) {
        public static final HeadMetadata EMPTY = new HeadMetadata(
                false, "minecraft:air", "", "", "", "", "", "", "", "", ""
        );
    }

    public record MatchResult(boolean confirmedMatch, boolean devCandidate, String reason) {
        public boolean shouldTrack(ModConfig config) {
            if (confirmedMatch) {
                return true;
            }
            return config.developmentMode && config.allowUnverifiedCandidatesInDev && devCandidate;
        }
    }

    public MatchResult evaluate(ArmorStand stand, ModConfig config) {
        ItemStack head = stand.getItemBySlot(EquipmentSlot.HEAD);
        if (head.isEmpty()) {
            return new MatchResult(false, false, "Empty head slot");
        }

        String itemId = BuiltInRegistries.ITEM.getKey(head.getItem()).toString();
        boolean isPlayerHead = head.is(Items.PLAYER_HEAD);
        boolean invisible = stand.isInvisible();
        HeadMetadata meta = extractHeadMetadata(head);

        for (ModConfig.VerifiedSignature sig : config.verifiedSignatures) {
            if (sig == null) continue;
            if (matchesSignature(stand, itemId, invisible, meta, sig)) {
                return new MatchResult(true, true, "Matched verified signature: " + sig.label);
            }
        }

        boolean candidate = invisible && isPlayerHead && !meta.textureSha256().isEmpty();
        if (config.verifiedSignatures.isEmpty()) {
            return new MatchResult(false, candidate, "No verified signatures configured yet");
        }
        return new MatchResult(false, candidate, "Did not match verified signatures");
    }

    public HeadMetadata extractHeadMetadata(ItemStack head) {
        if (head == null || head.isEmpty()) {
            return HeadMetadata.EMPTY;
        }

        Identifier id = BuiltInRegistries.ITEM.getKey(head.getItem());
        String itemId = id.toString();
        String displayName = head.getHoverName().getString();

        String customId = "";
        String customSummary = "";
        CustomData customData = head.get(DataComponents.CUSTOM_DATA);
        if (customData != null) {
            CompoundTag tag = customData.copyTag();
            customSummary = truncate(tag.toString(), 400);
            customId = findCustomId(tag);
        }

        String profileName = "";
        String profileUuid = "";
        String textureB64 = "";
        String decodedJson = "";
        String textureUrl = "";
        String textureSha256 = "";

        ResolvableProfile resolvable = head.get(DataComponents.PROFILE);
        if (resolvable != null) {
            GameProfile profile = resolvable.partialProfile();
            if (profile != null) {
                if (profile.name() != null) {
                    profileName = profile.name();
                }
                if (profile.id() != null) {
                    profileUuid = profile.id().toString();
                }
                Collection<Property> textures = profile.properties().get("textures");
                if (textures != null && !textures.isEmpty()) {
                    Property first = textures.iterator().next();
                    if (first != null && first.value() != null && !first.value().isEmpty()) {
                        textureB64 = first.value();
                        textureSha256 = sha256Hex(textureB64);
                        decodedJson = decodeBase64Safe(textureB64);
                        textureUrl = extractSkinUrl(decodedJson);
                    }
                }
            }
        }

        return new HeadMetadata(
                true,
                itemId,
                displayName,
                customId,
                customSummary,
                profileName,
                profileUuid,
                textureB64,
                decodedJson,
                textureUrl,
                textureSha256
        );
    }

    private boolean matchesSignature(
            ArmorStand stand,
            String itemId,
            boolean invisible,
            HeadMetadata meta,
            ModConfig.VerifiedSignature sig
    ) {
        if (sig.requireInvisible && !invisible) {
            return false;
        }
        String entityType = BuiltInRegistries.ENTITY_TYPE.getKey(stand.getType()).toString();
        if (!isBlank(sig.entityType) && !entityType.equalsIgnoreCase(sig.entityType.trim())) {
            return false;
        }
        if (!isBlank(sig.headItemId) && !itemId.equalsIgnoreCase(sig.headItemId.trim())) {
            return false;
        }

        boolean hasStrongConstraint = false;

        if (!isBlank(sig.textureSha256)) {
            hasStrongConstraint = true;
            if (!meta.textureSha256().equalsIgnoreCase(sig.textureSha256.trim())) {
                return false;
            }
        }
        if (!isBlank(sig.textureUrlContains)) {
            hasStrongConstraint = true;
            if (!meta.textureUrl().toLowerCase(Locale.ROOT)
                    .contains(sig.textureUrlContains.trim().toLowerCase(Locale.ROOT))) {
                return false;
            }
        }
        if (!isBlank(sig.customId)) {
            hasStrongConstraint = true;
            if (!meta.customId().equalsIgnoreCase(sig.customId.trim())) {
                return false;
            }
        }
        if (!isBlank(sig.displayNameContains)) {
            hasStrongConstraint = true;
            if (!meta.displayName().toLowerCase(Locale.ROOT)
                    .contains(sig.displayNameContains.trim().toLowerCase(Locale.ROOT))) {
                return false;
            }
        }

        return hasStrongConstraint;
    }

    private static String findCustomId(CompoundTag tag) {
        if (tag.contains("id")) {
            return tag.getStringOr("id", "");
        }
        if (tag.contains("ExtraAttributes")) {
            CompoundTag extra = tag.getCompoundOrEmpty("ExtraAttributes");
            if (extra.contains("id")) {
                return extra.getStringOr("id", "");
            }
        }
        return "";
    }

    private static String decodeBase64Safe(String value) {
        try {
            byte[] decoded = Base64.getDecoder().decode(value);
            return new String(decoded, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException ex) {
            return "";
        }
    }

    private static String extractSkinUrl(String json) {
        if (json == null || json.isEmpty()) {
            return "";
        }
        int marker = json.indexOf("\"url\"");
        if (marker < 0) return "";
        int colon = json.indexOf(':', marker);
        if (colon < 0) return "";
        int firstQuote = json.indexOf('"', colon + 1);
        if (firstQuote < 0) return "";
        int secondQuote = json.indexOf('"', firstQuote + 1);
        if (secondQuote < 0) return "";
        return json.substring(firstQuote + 1, secondQuote);
    }

    private static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException ex) {
            return "";
        }
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private static String truncate(String s, int max) {
        if (s == null || s.length() <= max) return s == null ? "" : s;
        return s.substring(0, max) + "...";
    }
}
