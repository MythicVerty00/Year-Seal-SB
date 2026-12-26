# Beach Ball Predictor (Standalone Fabric 26.2+ Mod)

Client-side visual assistance mod for Hypixel SkyBlock's **Year of the Seal** event, built specifically for **Minecraft Fabric >=26.2** (unobfuscated official Mojang names, **Java 25**, **Fabric Loom 1.17.16**, **Gradle 9.5.1+**).

> **Important honesty notes**
> 1. **Version matching:** This workspace cannot read your local `Bazaar Flipper` mod repository. Open `gradle.properties` and verify `minecraft_version`, `minecraft_range`, `loader_version`, `fabric_version`, `loom_version`, and `java_version` match your Bazaar Flipper project.
> 2. **Entity verification required:** The exact airborne entity properties of the Year of the Seal Bouncy Beach Ball are **not** hardcoded or assumed. `BOUNCY_BEACH_BALL` is only a preliminary inventory-item clue. Out of the box, confirmed tracking stays empty until you inspect a real airborne beach ball with Development Mode and add its verified signature to `config/beachballpredictor.json`.
> 3. **26.2+ Rendering (OpenGL & Vulkan compatible):** World markers use `net.minecraft.gizmos.Gizmos` inside `LevelRenderEvents.BEFORE_GIZMOS` with zero raw OpenGL calls, so rendering stays compatible with both OpenGL and Minecraft 26.2's optional Vulkan backend.
> 4. **Visual assistance only:** No auto-movement, camera rotation, simulated input, interaction automation, custom packets, or network requests.

## Toolchain Requirements (26.2+)

- **Minecraft:** `26.2` (unobfuscated — no Yarn mappings needed)
- **Fabric Compatibility Range:** `>=26.2`
- **Fabric Loom:** `1.17.16` (`net.fabricmc.fabric-loom`)
- **Fabric Loader:** `0.19.3`+
- **Fabric API:** `0.152.2+26.2` (or matching build for your 26.x release)
- **Java:** JDK `25`
- **Gradle:** `9.5.1`+

Note: Because Minecraft 26.2+ ships unobfuscated, this project uses standard `implementation` dependencies and the standard `jar` task (not `modImplementation` / `remapJar`).

## Project Layout

- `src/main/java/dev/beachballpredictor/BeachBallPredictorClient.java` — Mod entrypoint, tick/level-render hooks, `/bbp` client commands.
- `src/main/java/dev/beachballpredictor/config/ModConfig.java` — Gson config stored at `config/beachballpredictor.json`.
- `src/main/java/dev/beachballpredictor/config/ModConfigScreen.java` — Dependency-free vanilla settings screen (no Cloth Config or ModMenu required).
- `src/main/java/dev/beachballpredictor/config/KeybindHandler.java` — `KeyMapping` + `KeyMapping.Category` + `KeyMappingHelper` (`B` toggle, `O` settings, `I` inspect).
- `src/main/java/dev/beachballpredictor/detect/BeachBallDetector.java` — `ArmorStand`, `DataComponents.CUSTOM_DATA`, `DataComponents.PROFILE`, SHA-256 texture hash & URL matching.
- `src/main/java/dev/beachballpredictor/detect/AreaDetector.java` — Manual toggle by default, optional user-configured scoreboard keyword filter.
- `src/main/java/dev/beachballpredictor/dev/DevelopmentInspector.java` — Raycast + nearest-candidate inspector for invisible armor stands with clipboard JSON export.
- `src/main/java/dev/beachballpredictor/dev/DiagnosticRecorder.java` — Optional session recorder measuring predicted vs. actual landing error in blocks.
- `src/main/java/dev/beachballpredictor/physics/GroundHeightSampler.java` — Pure-Java interface for ground height queries.
- `src/main/java/dev/beachballpredictor/physics/BallMovementTracker.java` — Per-UUID fixed-size ring buffer, velocity/gravity fitting, bounce/teleport reset.
- `src/main/java/dev/beachballpredictor/physics/LandingPredictor.java` — Pure-Java ballistic & drag-damped landing solver.
- `src/main/java/dev/beachballpredictor/render/WorldMarkerRenderer.java` — `Gizmos.line` / `Gizmos.billboardText` ground ring, pin, arc, and `~t` label.
- `src/test/java/dev/beachballpredictor/physics/LandingPredictorTest.java` — Standalone JUnit 5 tests for the prediction math.

## Building the JAR

If Gradle Wrapper (`gradlew`) is not yet present in this folder, copy `gradlew`, `gradlew.bat`, and the `gradle/` folder from your Bazaar Flipper 26.2+ project (or run `gradle wrapper --gradle-version 9.5.1`).

1. Run unit tests for the prediction math:
   ```bash
   ./gradlew test
   ```
2. Build the standalone mod JAR (uses standard `jar` task on 26.2+):
   ```bash
   ./gradlew build
   ```
3. Find the compiled JAR inside:
   ```
   build/libs/beach-ball-predictor-0.1.0.jar
   ```
4. Drop that JAR into your Fabric `mods/` folder alongside Fabric API. Do **not** modify or replace Bazaar Flipper.

## Using the Development Inspector (First-Time Verification)

1. Open settings with **O** (or `/bbp config`).
2. Turn **Development Mode** **ON** (disabled by default).
3. Bounce a beach ball during Year of the Seal.
4. Aim toward the airborne ball and press **I** or run `/bbp inspect` (or `/bbp inspect nearest` if moving too fast).
5. Run `/bbp copy` to copy the full structured JSON report to your clipboard.
6. Add the verified `textureSha256`, `textureUrlContains`, or `customId` into `config/beachballpredictor.json` under `verifiedSignatures`, then run `/bbp reload`.

## Client Commands

- `/bbp toggle` — Enable or disable predictor
- `/bbp config` — Open settings screen
- `/bbp reload` — Reload `config/beachballpredictor.json`
- `/bbp inspect` — Inspect targeted entity (Dev Mode)
- `/bbp inspect nearest` — Inspect nearest armor stand wearing a head (Dev Mode)
- `/bbp copy` — Copy last inspection report to clipboard (Dev Mode)
- `/bbp record` — Toggle diagnostic recording (Dev Mode)
- `/bbp export` — Export recorded bounce accuracy data to `config/beachballpredictor/diagnostics/`
- `/bbp status` — Show concise tracked ball count, mode, and confirmed signature count
