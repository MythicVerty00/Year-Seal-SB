import { Download, RotateCcw, ArrowRight } from 'lucide-react';
import {
  DEFAULT_MOD_BUILD_CONFIG,
  ModBuildConfig,
  VERSION_PRESETS,
} from '../modProject/types';

interface OverviewViewProps {
  buildConfig: ModBuildConfig;
  fileCount: number;
  onChangeBuildConfig: (next: ModBuildConfig) => void;
  onDownloadZip: () => void;
  onNavigate: (tab: 'overview' | 'physics' | 'inspector' | 'files') => void;
  downloading: boolean;
}

export function OverviewView({
  buildConfig,
  fileCount,
  onChangeBuildConfig,
  onDownloadZip,
  onNavigate,
  downloading,
}: OverviewViewProps) {
  const updateField = <K extends keyof ModBuildConfig>(key: K, value: ModBuildConfig[K]) => {
    onChangeBuildConfig({ ...buildConfig, [key]: value });
  };

  return (
    <div className="space-y-10">
      {/* Split Hero: Editorial intro + live Bazaar Flipper toolchain form */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-5">
          <p className="text-xs font-medium text-teal-700 tracking-wide">
            Standalone Fabric 26.2+ Mod · Unobfuscated · Visual Assistance Only
          </p>
          <h1
            className="text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.08]"
            style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
          >
            Beach Ball Predictor for Year of the Seal
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
            A lightweight, client-side Fabric project built for Minecraft 26.2 and above
            (Java 25, unobfuscated official Mojang names, OpenGL &amp; Vulkan safe{' '}
            <span className="font-mono text-sm">Gizmos</span> rendering). Completely separate from
            Bazaar Flipper.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={onDownloadZip}
              disabled={downloading}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {downloading ? 'Building ZIP…' : 'Download Complete Project ZIP'}
            </button>
            <button
              onClick={() => onNavigate('physics')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 hover:text-slate-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Physics Lab
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="pt-4 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-6">
            <div>
              <div className="text-xs text-slate-500">Mod ID</div>
              <div className="mt-1 text-sm font-mono font-semibold text-slate-900">
                beachballpredictor
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Minecraft Range</div>
              <div className="mt-1 text-sm font-mono font-semibold text-slate-900 tabular-nums">
                {buildConfig.minecraftRange}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Mappings</div>
              <div className="mt-1 text-sm font-mono font-semibold text-slate-900">
                Unobfuscated
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Config File</div>
              <div className="mt-1 text-sm font-mono font-semibold text-slate-900 truncate">
                beachballpredictor.json
              </div>
            </div>
          </div>
        </div>

        {/* Version Matcher Card (Single elevation, hairline border) */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2
                className="text-base font-semibold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Match Your Bazaar Flipper 26.2+ Versions
              </h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                This workspace cannot read your local Bazaar Flipper repository. Confirm the values
                below match its <span className="font-mono text-slate-700">gradle.properties</span>{' '}
                (no Yarn mappings needed on 26.2+).
              </p>
            </div>
            <button
              onClick={() => onChangeBuildConfig(DEFAULT_MOD_BUILD_CONFIG)}
              title="Reset to defaults"
              className="p-2 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {VERSION_PRESETS.map((preset) => {
              const active = buildConfig.minecraftRange === preset.config.minecraftRange;
              return (
                <button
                  key={preset.id}
                  onClick={() => onChangeBuildConfig({ ...buildConfig, ...preset.config })}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-600 font-medium">Compile Minecraft</span>
              <input
                value={buildConfig.minecraftVersion}
                onChange={(e) => updateField('minecraftVersion', e.target.value)}
                className="w-full px-2.5 py-2 font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-600 font-medium">fabric.mod.json Range</span>
              <input
                value={buildConfig.minecraftRange}
                onChange={(e) => updateField('minecraftRange', e.target.value)}
                className="w-full px-2.5 py-2 font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-600 font-medium">Java Release</span>
              <input
                type="number"
                min={21}
                max={27}
                value={buildConfig.javaVersion}
                onChange={(e) =>
                  updateField('javaVersion', Math.max(21, parseInt(e.target.value, 10) || 25))
                }
                className="w-full px-2.5 py-2 font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-teal-600 tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-600 font-medium">Gradle Version</span>
              <input
                value={buildConfig.gradleVersion}
                onChange={(e) => updateField('gradleVersion', e.target.value)}
                className="w-full px-2.5 py-2 font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-600 font-medium">Fabric Loader</span>
              <input
                value={buildConfig.loaderVersion}
                onChange={(e) => updateField('loaderVersion', e.target.value)}
                className="w-full px-2.5 py-2 font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-600 font-medium">Fabric Loom</span>
              <input
                value={buildConfig.loomVersion}
                onChange={(e) => updateField('loomVersion', e.target.value)}
                className="w-full px-2.5 py-2 font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
              />
            </label>
            <label className="col-span-2 space-y-1">
              <span className="text-slate-600 font-medium">Fabric API</span>
              <input
                value={buildConfig.fabricApiVersion}
                onChange={(e) => updateField('fabricApiVersion', e.target.value)}
                className="w-full px-2.5 py-2 font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
              />
            </label>
          </div>
          <p className="text-[11px] text-slate-500">
            Bundling <span className="font-mono text-slate-700">{fileCount}</span> files using{' '}
            <span className="font-mono text-slate-700">net.fabricmc.fabric-loom</span> &amp;{' '}
            <span className="font-mono text-slate-700">implementation</span> deps.
          </p>
        </div>
      </section>

      {/* Architecture Breakdown */}
      <section className="border-t border-slate-200 pt-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <h2
            className="text-xl font-bold tracking-tight text-slate-900"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Mod Architecture & Verification Status
          </h2>
          <p className="text-xs text-slate-500">
            Zero hardcoded unverified SkyBlock IDs or textures
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-slate-200 border border-slate-200 rounded-xl overflow-hidden">
          {[
            {
              title: '01. Entity Detection & Inspector',
              meta: 'BeachBallDetector · DevelopmentInspector',
              body: 'Inspects candidate ArmorStand entities, invisibility flags, equipped player heads, DataComponents.CUSTOM_DATA, and ResolvableProfile Base64 texture hashes. Confirmed tracking stays off until you add a verified signature from /bbp copy.',
            },
            {
              title: '02. Pure-Java Movement & Solver',
              meta: 'BallMovementTracker · LandingPredictor',
              body: 'Fixed-size ring buffer fits horizontal velocity and vertical gravity from non-duplicate position packets. Detects bounces and teleports, samples real block collision heights, and ships with JUnit 5 unit tests.',
            },
            {
              title: '03. OpenGL & Vulkan Safe Overlay',
              meta: 'WorldMarkerRenderer · Gizmos API',
              body: 'Uses LevelRenderEvents.BEFORE_GIZMOS with Gizmos.line and Gizmos.billboardText (zero raw OpenGL calls) to draw a smooth landing ring, vertical pin, trajectory arc, and ~t estimate. Low-confidence markers render dashed or hide completely.',
            },
          ].map((item) => (
            <div key={item.title} className="bg-white p-6 space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
              <p className="text-xs font-mono text-slate-500">{item.meta}</p>
              <p className="text-sm text-slate-600 leading-relaxed pt-1">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Open Items Before Final Verification */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-8 border-t border-slate-200 pt-8">
        <div className="space-y-4">
          <h2
            className="text-lg font-bold tracking-tight text-slate-900"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Still Needed From In-Game Inspection
          </h2>
          <div className="divide-y divide-slate-200 border border-slate-200 bg-white rounded-xl overflow-hidden">
            {[
              {
                label: 'Airborne Entity Type',
                detail: 'Confirm whether Year of the Seal uses an invisible ArmorStandEntity (or an ItemDisplayEntity).',
              },
              {
                label: 'Player Head Texture Hash',
                detail: 'Capture the exact SHA-256 hash and decoded texture URL via /bbp inspect and /bbp copy.',
              },
              {
                label: 'CUSTOM_DATA Preservation',
                detail: 'Verify whether BOUNCY_BEACH_BALL survives on the airborne armor stand’s head item.',
              },
              {
                label: 'Motion Physics Model',
                detail: 'Run /bbp record and /bbp export over 10–20 bounces to verify gravity, drag, and bounce restitution.',
              },
            ].map((row) => (
              <div key={row.label} className="p-4 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4">
                <div className="text-xs font-semibold text-slate-900 sm:w-44 shrink-0">
                  {row.label}
                </div>
                <div className="text-xs text-slate-600 leading-relaxed">{row.detail}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <h2
            className="text-lg font-bold tracking-tight text-slate-900"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Strict Visual-Assistance Boundaries
          </h2>
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 text-sm text-slate-600 leading-relaxed">
            <p>
              <strong className="text-slate-900 font-semibold">Client-side read-only:</strong> Only
              reads entities and collision shapes already delivered to your Minecraft client.
            </p>
            <p>
              <strong className="text-slate-900 font-semibold">No automation:</strong> Zero player
              movement, camera rotation, simulated mouse clicks, keyboard injection, custom packets,
              or network requests.
            </p>
            <p>
              <strong className="text-slate-900 font-semibold">Getting the .jar file:</strong> This
              web sandbox has no JDK 25 / Gradle compiler, so download the project ZIP and either
              run <span className="font-mono text-xs text-slate-800">build.bat</span> /{' '}
              <span className="font-mono text-xs text-slate-800">./build.sh</span> locally, or push
              the folder to GitHub to let the included{' '}
              <span className="font-mono text-xs text-slate-800">.github/workflows/build.yml</span>{' '}
              compile and attach the real JAR automatically.
            </p>
            <p className="pt-1 text-xs text-slate-500">
              Output JAR: <span className="font-mono text-slate-700">build/libs/beach-ball-predictor-{buildConfig.modVersion}.jar</span>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
