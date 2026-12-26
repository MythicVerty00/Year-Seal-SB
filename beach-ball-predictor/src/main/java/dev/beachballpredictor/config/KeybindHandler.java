package dev.beachballpredictor.config;

import com.mojang.blaze3d.platform.InputConstants;
import dev.beachballpredictor.BeachBallPredictorClient;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.minecraft.client.KeyMapping;
import net.minecraft.resources.Identifier;

/**
 * Registers configurable client key mappings using the Fabric 26.2+ KeyMappingHelper API.
 */
public final class KeybindHandler {
    public static final KeyMapping.Category CATEGORY = KeyMapping.Category.register(
            Identifier.fromNamespaceAndPath(BeachBallPredictorClient.MOD_ID, "controls")
    );

    public static KeyMapping togglePredictor;
    public static KeyMapping openConfig;
    public static KeyMapping inspectTarget;
    public static KeyMapping copyInspection;

    private KeybindHandler() {}

    public static void register() {
        togglePredictor = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.beachballpredictor.toggle",
                InputConstants.Type.KEYBOARD,
                InputConstants.KEY_B,
                CATEGORY
        ));
        openConfig = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.beachballpredictor.open_config",
                InputConstants.Type.KEYBOARD,
                InputConstants.KEY_O,
                CATEGORY
        ));
        inspectTarget = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.beachballpredictor.inspect",
                InputConstants.Type.KEYBOARD,
                InputConstants.KEY_I,
                CATEGORY
        ));
        copyInspection = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.beachballpredictor.copy_inspection",
                InputConstants.Type.KEYBOARD,
                InputConstants.UNKNOWN.getValue(),
                CATEGORY
        ));
    }
}
