import { ModBuildConfig, ModFileEntry } from './types';

export function buildGradleAndMetaFiles(cfg: ModBuildConfig): ModFileEntry[] {
  const mavenGroup = 'dev.beachballpredictor';
  const archivesBaseName = 'beach-ball-predictor';

  const gradleProperties = `# Beach Ball Predictor — Gradle properties (Minecraft 26.2+ unobfuscated)
# Confirm these values against your existing Bazaar Flipper mod's gradle.properties.
org.gradle.jvmargs=-Xmx2G
org.gradle.parallel=true

# Target Minecraft & Fabric toolchain (26.2+ ships unobfuscated: no Yarn mappings required)
minecraft_version=${cfg.minecraftVersion}
minecraft_range=${cfg.minecraftRange}
loader_version=${cfg.loaderVersion}
loom_version=${cfg.loomVersion}
fabric_version=${cfg.fabricApiVersion}
gradle_version=${cfg.gradleVersion}
java_version=${cfg.javaVersion}

# Standalone mod identity (separate from Bazaar Flipper)
mod_version=${cfg.modVersion}
maven_group=${mavenGroup}
archives_base_name=${archivesBaseName}
`;

  const settingsGradle = `pluginManagement {
    repositories {
        maven {
            name = 'Fabric'
            url = 'https://maven.fabricmc.net/'
        }
        mavenCentral()
        gradlePluginPortal()
    }
}

rootProject.name = 'beach-ball-predictor'
`;

  const buildGradle = `buildscript {
    repositories {
        maven {
            name = 'Fabric'
            url = 'https://maven.fabricmc.net/'
        }
        mavenCentral()
        gradlePluginPortal()
    }
    dependencies {
        classpath 'net.fabricmc:fabric-loom:1.17'
    }
}

apply plugin: 'net.fabricmc.fabric-loom'
apply plugin: 'maven-publish'

version = project.mod_version
group = project.maven_group

base {
    archivesName = project.archives_base_name
}

repositories {
    mavenCentral()
}

dependencies {
    minecraft "com.mojang:minecraft:\${project.minecraft_version}"

    // Standard implementation configurations for unobfuscated 26.2+ builds
    implementation "net.fabricmc:fabric-loader:\${project.loader_version}"
    implementation "net.fabricmc.fabric-api:fabric-api:\${project.fabric_version}"

    // Unit testing for the decoupled pure-Java prediction engine
    testImplementation platform('org.junit:junit-bom:5.11.4')
    testImplementation 'org.junit.jupiter:junit-jupiter'
    testRuntimeOnly 'org.junit.platform:junit-platform-launcher'
}

test {
    useJUnitPlatform()
}

processResources {
    inputs.property "version", project.version
    inputs.property "minecraft_range", project.minecraft_range
    inputs.property "loader_version", project.loader_version
    inputs.property "java_version", project.java_version

    filesMatching("fabric.mod.json") {
        expand(
            "version": project.version,
            "minecraft_range": project.minecraft_range,
            "loader_version": project.loader_version,
            "java_version": project.java_version
        )
    }
}

tasks.withType(JavaCompile).configureEach {
    it.options.release = Integer.parseInt(project.java_version)
    it.options.encoding = "UTF-8"
}

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(Integer.parseInt(project.java_version))
    }
    withSourcesJar()
}

jar {
    from("LICENSE") {
        rename { "\${it}_\${project.base.archivesName.get()}" }
    }
}
`;

  const fabricModJson = `{
  "schemaVersion": 1,
  "id": "beachballpredictor",
  "version": "\${version}",
  "name": "Beach Ball Predictor",
  "description": "Client-side visual landing marker and trajectory preview for Hypixel SkyBlock's Year of the Seal event (Fabric 26.2+).",
  "authors": [
    "Local Developer"
  ],
  "contact": {},
  "license": "MIT",
  "environment": "client",
  "entrypoints": {
    "client": [
      "dev.beachballpredictor.BeachBallPredictorClient"
    ]
  },
  "depends": {
    "fabricloader": ">=\${loader_version}",
    "minecraft": "\${minecraft_range}",
    "java": ">=\${java_version}",
    "fabric-api": "*"
  }
}
`;

  const langEnUs = `{
  "key.categories.beachballpredictor": "Beach Ball Predictor",
  "key.category.beachballpredictor.controls": "Beach Ball Predictor",
  "key.beachballpredictor.toggle": "Toggle Predictor",
  "key.beachballpredictor.open_config": "Open Settings",
  "key.beachballpredictor.inspect": "Inspect Targeted Entity",
  "key.beachballpredictor.copy_inspection": "Copy Entity Report"
}
`;

  const gitignore = `.gradle/
build/
out/
run/
.idea/
*.iml
*.ipr
*.iws
.DS_Store
`;

  const readme = `# Beach Ball Predictor (Standalone Fabric 26.2+ Mod)

Client-side visual assistance mod for Hypixel SkyBlock's **Year of the Seal** event, built specifically for **Minecraft Fabric ${cfg.minecraftRange}** (unobfuscated official Mojang names, **Java ${cfg.javaVersion}**, **Fabric Loom ${cfg.loomVersion}**, **Gradle ${cfg.gradleVersion}+**).

> **Important honesty notes**
> 1. **Version matching:** This workspace cannot read your local \`Bazaar Flipper\` mod repository. Open \`gradle.properties\` and verify \`minecraft_version\`, \`minecraft_range\`, \`loader_version\`, \`fabric_version\`, \`loom_version\`, and \`java_version\` match your Bazaar Flipper project.
> 2. **Entity verification required:** The exact airborne entity properties of the Year of the Seal Bouncy Beach Ball are **not** hardcoded or assumed. \`BOUNCY_BEACH_BALL\` is only a preliminary inventory-item clue. Out of the box, confirmed tracking stays empty until you inspect a real airborne beach ball with Development Mode and add its verified signature to \`config/beachballpredictor.json\`.
> 3. **26.2+ Rendering (OpenGL & Vulkan compatible):** World markers use \`net.minecraft.gizmos.Gizmos\` inside \`LevelRenderEvents.BEFORE_GIZMOS\` with zero raw OpenGL calls, so rendering stays compatible with both OpenGL and Minecraft 26.2's optional Vulkan backend.
> 4. **Visual assistance only:** No auto-movement, camera rotation, simulated input, interaction automation, custom packets, or network requests.

## Toolchain Requirements (26.2+)

- **Minecraft:** \`${cfg.minecraftVersion}\` (unobfuscated — no Yarn mappings needed)
- **Fabric Compatibility Range:** \`${cfg.minecraftRange}\`
- **Fabric Loom:** \`${cfg.loomVersion}\` (\`net.fabricmc.fabric-loom\`)
- **Fabric Loader:** \`${cfg.loaderVersion}\`+
- **Fabric API:** \`${cfg.fabricApiVersion}\` (or matching build for your 26.x release)
- **Java:** JDK \`${cfg.javaVersion}\`
- **Gradle:** \`${cfg.gradleVersion}\`+

Note: Because Minecraft 26.2+ ships unobfuscated, this project uses standard \`implementation\` dependencies and the standard \`jar\` task (not \`modImplementation\` / \`remapJar\`).

## Project Layout

- \`src/main/java/dev/beachballpredictor/BeachBallPredictorClient.java\` — Mod entrypoint, tick/level-render hooks, \`/bbp\` client commands.
- \`src/main/java/dev/beachballpredictor/config/ModConfig.java\` — Gson config stored at \`config/beachballpredictor.json\`.
- \`src/main/java/dev/beachballpredictor/config/ModConfigScreen.java\` — Dependency-free vanilla settings screen (no Cloth Config or ModMenu required).
- \`src/main/java/dev/beachballpredictor/config/KeybindHandler.java\` — \`KeyMapping\` + \`KeyMapping.Category\` + \`KeyMappingHelper\` (\`B\` toggle, \`O\` settings, \`I\` inspect).
- \`src/main/java/dev/beachballpredictor/detect/BeachBallDetector.java\` — \`ArmorStand\`, \`DataComponents.CUSTOM_DATA\`, \`DataComponents.PROFILE\`, SHA-256 texture hash & URL matching.
- \`src/main/java/dev/beachballpredictor/detect/AreaDetector.java\` — Manual toggle by default, optional user-configured scoreboard keyword filter.
- \`src/main/java/dev/beachballpredictor/dev/DevelopmentInspector.java\` — Raycast + nearest-candidate inspector for invisible armor stands with clipboard JSON export.
- \`src/main/java/dev/beachballpredictor/dev/DiagnosticRecorder.java\` — Optional session recorder measuring predicted vs. actual landing error in blocks.
- \`src/main/java/dev/beachballpredictor/physics/GroundHeightSampler.java\` — Pure-Java interface for ground height queries.
- \`src/main/java/dev/beachballpredictor/physics/BallMovementTracker.java\` — Per-UUID fixed-size ring buffer, velocity/gravity fitting, bounce/teleport reset.
- \`src/main/java/dev/beachballpredictor/physics/LandingPredictor.java\` — Pure-Java ballistic & drag-damped landing solver.
- \`src/main/java/dev/beachballpredictor/render/WorldMarkerRenderer.java\` — \`Gizmos.line\` / \`Gizmos.billboardText\` ground ring, pin, arc, and \`~t\` label.
- \`src/test/java/dev/beachballpredictor/physics/LandingPredictorTest.java\` — Standalone JUnit 5 tests for the prediction math.

## Building the JAR

If Gradle Wrapper (\`gradlew\`) is not yet present in this folder, copy \`gradlew\`, \`gradlew.bat\`, and the \`gradle/\` folder from your Bazaar Flipper 26.2+ project (or run \`gradle wrapper --gradle-version ${cfg.gradleVersion}\`).

1. Run unit tests for the prediction math:
   \`\`\`bash
   ./gradlew test
   \`\`\`
2. Build the standalone mod JAR (uses standard \`jar\` task on 26.2+):
   \`\`\`bash
   ./gradlew build
   \`\`\`
3. Find the compiled JAR inside:
   \`\`\`
   build/libs/beach-ball-predictor-${cfg.modVersion}.jar
   \`\`\`
4. Drop that JAR into your Fabric \`mods/\` folder alongside Fabric API. Do **not** modify or replace Bazaar Flipper.

## Using the Development Inspector (First-Time Verification)

1. Open settings with **O** (or \`/bbp config\`).
2. Turn **Development Mode** **ON** (disabled by default).
3. Bounce a beach ball during Year of the Seal.
4. Aim toward the airborne ball and press **I** or run \`/bbp inspect\` (or \`/bbp inspect nearest\` if moving too fast).
5. Run \`/bbp copy\` to copy the full structured JSON report to your clipboard.
6. Add the verified \`textureSha256\`, \`textureUrlContains\`, or \`customId\` into \`config/beachballpredictor.json\` under \`verifiedSignatures\`, then run \`/bbp reload\`.

## Client Commands

- \`/bbp toggle\` — Enable or disable predictor
- \`/bbp config\` — Open settings screen
- \`/bbp reload\` — Reload \`config/beachballpredictor.json\`
- \`/bbp inspect\` — Inspect targeted entity (Dev Mode)
- \`/bbp inspect nearest\` — Inspect nearest armor stand wearing a head (Dev Mode)
- \`/bbp copy\` — Copy last inspection report to clipboard (Dev Mode)
- \`/bbp record\` — Toggle diagnostic recording (Dev Mode)
- \`/bbp export\` — Export recorded bounce accuracy data to \`config/beachballpredictor/diagnostics/\`
- \`/bbp status\` — Show concise tracked ball count, mode, and confirmed signature count
`;

  const license = `MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
`;

  const githubWorkflow = `name: Build Fabric Mod JAR

on:
  push:
  workflow_dispatch:

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up JDK ${cfg.javaVersion}
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '${cfg.javaVersion}'

      - name: Set up Gradle ${cfg.gradleVersion}
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '${cfg.gradleVersion}'

      - name: Run unit tests and build mod JAR
        run: gradle test build --no-daemon

      - name: Upload built mod JAR
        uses: actions/upload-artifact@v4
        with:
          name: beach-ball-predictor-${cfg.modVersion}
          path: |
            build/libs/*.jar
            !build/libs/*-sources.jar
`;

  const buildSh = `#!/usr/bin/env bash
set -euo pipefail

if [ -x "./gradlew" ]; then
  ./gradlew test build
elif command -v gradle >/dev/null 2>&1; then
  gradle test build
else
  echo "Gradle is not installed. Copy gradlew, gradlew.bat, and gradle/ from your Bazaar Flipper project,"
  echo "install Gradle ${cfg.gradleVersion}+ with JDK ${cfg.javaVersion}, or push this folder to GitHub to build via Actions."
  exit 1
fi

echo ""
echo "Built JAR location:"
ls -lh build/libs/*.jar
`;

  const buildBat = `@echo off
setlocal
if exist "gradlew.bat" (
  call gradlew.bat test build
) else (
  where gradle >nul 2>&1
  if errorlevel 1 (
    echo Gradle is not installed. Copy gradlew, gradlew.bat, and gradle\\ from your Bazaar Flipper project,
    echo install Gradle ${cfg.gradleVersion}+ with JDK ${cfg.javaVersion}, or push this folder to GitHub to build via Actions.
    exit /b 1
  )
  call gradle test build
)
if errorlevel 1 exit /b 1
echo.
echo Built JAR is inside build\\libs\\
dir /b build\\libs\\*.jar
`;

  return [
    {
      path: 'gradle.properties',
      language: 'properties',
      category: 'Build & Metadata',
      summary: 'Unobfuscated Minecraft 26.2+, Fabric Loader, Fabric API, Loom 1.17, Gradle 9.5.1, and Java 25.',
      content: gradleProperties,
    },
    {
      path: 'settings.gradle',
      language: 'gradle',
      category: 'Build & Metadata',
      summary: 'Standalone Gradle root project name and Fabric Maven repository.',
      content: settingsGradle,
    },
    {
      path: 'build.gradle',
      language: 'gradle',
      category: 'Build & Metadata',
      summary: 'Unobfuscated net.fabricmc.fabric-loom build script using implementation, Java 25 toolchain, and JUnit 5.',
      content: buildGradle,
    },
    {
      path: '.github/workflows/build.yml',
      language: 'text',
      category: 'Build & Metadata',
      summary: 'GitHub Actions workflow that compiles the real .jar with JDK 25 and Gradle 9.5.1 in the cloud.',
      content: githubWorkflow,
    },
    {
      path: 'build.sh',
      language: 'text',
      category: 'Build & Metadata',
      summary: 'macOS/Linux one-command helper to test and build the mod JAR.',
      content: buildSh,
    },
    {
      path: 'build.bat',
      language: 'text',
      category: 'Build & Metadata',
      summary: 'Windows one-command helper to test and build the mod JAR.',
      content: buildBat,
    },
    {
      path: 'src/main/resources/fabric.mod.json',
      language: 'json',
      category: 'Build & Metadata',
      summary: 'Client-only Fabric mod metadata targeting Minecraft >=26.2 and Java >=25.',
      content: fabricModJson,
    },
    {
      path: 'src/main/resources/assets/beachballpredictor/lang/en_us.json',
      language: 'json',
      category: 'Build & Metadata',
      summary: 'KeyMapping category and label translations.',
      content: langEnUs,
    },
    {
      path: '.gitignore',
      language: 'text',
      category: 'Build & Metadata',
      summary: 'Standard Gradle and IDE ignores.',
      content: gitignore,
    },
    {
      path: 'LICENSE',
      language: 'text',
      category: 'Tests & Docs',
      summary: 'MIT License included in built JAR.',
      content: license,
    },
    {
      path: 'README.md',
      language: 'markdown',
      category: 'Tests & Docs',
      summary: 'Fabric 26.2+ build instructions, Java 25 / Loom 1.17 notes, and inspector walkthrough.',
      content: readme,
    },
  ];
}
