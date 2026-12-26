import { useEffect, useMemo, useState } from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { ModBuildConfig } from '../modProject/types';
import { runBallSimulation, SIM_SCENARIOS } from '../physics/simulator';

interface PhysicsLabViewProps {
  buildConfig: ModBuildConfig;
  onChangeBuildConfig: (next: ModBuildConfig) => void;
}

export function PhysicsLabView({ buildConfig, onChangeBuildConfig }: PhysicsLabViewProps) {
  const [scenarioId, setScenarioId] = useState(SIM_SCENARIOS[0].id);
  const [tickIndex, setTickIndex] = useState(14);
  const [playing, setPlaying] = useState(false);

  const [showMarker, setShowMarker] = useState(true);
  const [showPin, setShowPin] = useState(true);
  const [showArc, setShowArc] = useState(true);
  const [showEta, setShowEta] = useState(true);
  const [hideLowConf, setHideLowConf] = useState(false);

  const scenario = useMemo(
    () => SIM_SCENARIOS.find((s) => s.id === scenarioId) ?? SIM_SCENARIOS[0],
    [scenarioId]
  );
  const sim = useMemo(() => runBallSimulation(scenario), [scenario]);
  const maxTickIdx = Math.max(0, sim.predictionsByTick.length - 1);

  useEffect(() => {
    setTickIndex((prev) => Math.min(prev, maxTickIdx));
  }, [maxTickIdx]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setTickIndex((prev) => {
        if (prev >= maxTickIdx) {
          setPlaying(false);
          return maxTickIdx;
        }
        return prev + 1;
      });
    }, 65);
    return () => window.clearInterval(id);
  }, [playing, maxTickIdx]);

  const currentEntry = sim.predictionsByTick[Math.min(tickIndex, maxTickIdx)];
  const currentBall = sim.truePath[Math.min(tickIndex, sim.truePath.length - 1)] ?? sim.truePath[0];
  const pred = currentEntry?.pred;
  const visiblePred =
    pred && pred.valid && !(hideLowConf && pred.confidence === 'LOW') ? pred : null;

  const liveError = visiblePred
    ? Math.abs(visiblePred.predictedX - sim.actualLanding.x)
    : null;

  // SVG viewport mapping
  const width = 820;
  const height = 380;
  const padL = 48;
  const padR = 32;
  const padT = 36;
  const padB = 48;
  const worldMaxX = Math.max(16, Math.ceil(sim.actualLanding.x + 3));
  const worldMaxY = Math.max(
    6.5,
    Math.ceil(Math.max(...sim.truePath.map((p) => p.y)) + 1.4)
  );

  const toX = (wx: number) => padL + (wx / worldMaxX) * (width - padL - padR);
  const toY = (wy: number) => height - padB - (wy / worldMaxY) * (height - padT - padB);

  const terrainPath = useMemo(() => {
    const pts = sim.terrainPoints.map((p) => `${toX(p.x).toFixed(1)},${toY(p.y).toFixed(1)}`);
    const last = sim.terrainPoints[sim.terrainPoints.length - 1];
    return `M ${pts.join(' L ')} L ${toX(last.x).toFixed(1)},${height - padB} L ${toX(0).toFixed(1)},${height - padB} Z`;
  }, [sim.terrainPoints, worldMaxX, worldMaxY]);

  const terrainStroke = useMemo(
    () =>
      sim.terrainPoints
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.x).toFixed(1)},${toY(p.y).toFixed(1)}`)
        .join(' '),
    [sim.terrainPoints, worldMaxX, worldMaxY]
  );

  const arcPath = useMemo(() => {
    if (!visiblePred || visiblePred.arcPoints.length < 2) return '';
    return visiblePred.arcPoints
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.x).toFixed(1)},${toY(p.y).toFixed(1)}`)
      .join(' ');
  }, [visiblePred, worldMaxX, worldMaxY]);

  const historyPath = useMemo(() => {
    const slice = sim.truePath.slice(0, tickIndex + 1);
    if (slice.length < 2) return '';
    return slice
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.x).toFixed(1)},${toY(p.y).toFixed(1)}`)
      .join(' ');
  }, [sim.truePath, tickIndex, worldMaxX, worldMaxY]);

  const visibleSamples = sim.observedSamples.filter((s) => s.tick <= tickIndex);
  const markerRadiusPx = (buildConfig.defaultMarkerRadius / worldMaxX) * (width - padL - padR);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Prediction Math Lab
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Interactive mirror of <span className="font-mono text-xs">BallMovementTracker.java</span>{' '}
            and <span className="font-mono text-xs">LandingPredictor.java</span>. Step through ticks
            to verify how the solver handles non-vanilla gravity, drag, packet jitter, and uneven
            ground.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {SIM_SCENARIOS.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setPlaying(false);
                setScenarioId(s.id);
                setTickIndex(12);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                scenarioId === s.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Viewport + Overlay Config Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400">
              <span>{scenario.description}</span>
              <span className="font-mono tabular-nums text-slate-300 shrink-0 ml-4">
                tick {tickIndex} / {maxTickIdx}
              </span>
            </div>

            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto block select-none"
              role="img"
              aria-label="Beach ball trajectory prediction simulation"
            >
              {/* Grid lines */}
              {Array.from({ length: Math.floor(worldMaxY) + 1 }).map((_, y) => (
                <g key={`gy-${y}`}>
                  <line
                    x1={padL}
                    y1={toY(y)}
                    x2={width - padR}
                    y2={toY(y)}
                    stroke="#1e293b"
                    strokeWidth={1}
                  />
                  <text
                    x={padL - 8}
                    y={toY(y) + 4}
                    textAnchor="end"
                    fill="#64748b"
                    fontSize={10}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {y}b
                  </text>
                </g>
              ))}
              {Array.from({ length: Math.floor(worldMaxX / 2) + 1 }).map((_, i) => {
                const x = i * 2;
                return (
                  <g key={`gx-${x}`}>
                    <line
                      x1={toX(x)}
                      y1={padT}
                      x2={toX(x)}
                      y2={height - padB}
                      stroke="#1e293b"
                      strokeWidth={1}
                    />
                    <text
                      x={toX(x)}
                      y={height - padB + 16}
                      textAnchor="middle"
                      fill="#64748b"
                      fontSize={10}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {x}b
                    </text>
                  </g>
                );
              })}

              {/* Terrain surface */}
              <path d={terrainPath} fill="#1e293b" />
              <path d={terrainStroke} fill="none" stroke="#475569" strokeWidth={2} />

              {/* Actual landing reference line */}
              <g>
                <line
                  x1={toX(sim.actualLanding.x)}
                  y1={toY(sim.actualLanding.y) - 10}
                  x2={toX(sim.actualLanding.x)}
                  y2={toY(sim.actualLanding.y) + 10}
                  stroke="#94a3b8"
                  strokeWidth={1.5}
                />
                <text
                  x={toX(sim.actualLanding.x)}
                  y={height - padB + 32}
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize={10}
                  fontFamily="JetBrains Mono, monospace"
                >
                  actual {sim.actualLanding.x.toFixed(1)}b
                </text>
              </g>

              {/* Traveled path */}
              {historyPath && (
                <path
                  d={historyPath}
                  fill="none"
                  stroke="#475569"
                  strokeWidth={1.5}
                  strokeDasharray="3 3"
                />
              )}

              {/* Observed server packet samples */}
              {visibleSamples.map((s) => (
                <circle
                  key={`s-${s.tick}`}
                  cx={toX(s.x)}
                  cy={toY(s.y)}
                  r={3}
                  fill="#e2e8f0"
                  opacity={0.7}
                />
              ))}

              {/* Predicted forward trajectory arc */}
              {showArc && arcPath && (
                <path
                  d={arcPath}
                  fill="none"
                  stroke={buildConfig.defaultArcColor}
                  strokeWidth={2.2}
                  strokeOpacity={
                    buildConfig.defaultArcOpacity * (visiblePred?.confidence === 'LOW' ? 0.45 : 1)
                  }
                  strokeDasharray={visiblePred?.confidence === 'LOW' ? '5 4' : undefined}
                />
              )}

              {/* Predicted landing circle (side-projected ground ellipse) + vertical pin */}
              {showMarker && visiblePred && (
                <g
                  opacity={
                    buildConfig.defaultMarkerOpacity *
                    (visiblePred.confidence === 'LOW' ? 0.45 : 1)
                  }
                >
                  <ellipse
                    cx={toX(visiblePred.predictedX)}
                    cy={toY(visiblePred.predictedY)}
                    rx={Math.max(10, markerRadiusPx)}
                    ry={6}
                    fill={buildConfig.defaultMarkerColor}
                    fillOpacity={0.18}
                    stroke={buildConfig.defaultMarkerColor}
                    strokeWidth={2}
                    strokeDasharray={visiblePred.confidence === 'LOW' ? '4 3' : undefined}
                  />
                  {showPin && (
                    <line
                      x1={toX(visiblePred.predictedX)}
                      y1={toY(visiblePred.predictedY)}
                      x2={toX(visiblePred.predictedX)}
                      y2={toY(visiblePred.predictedY) - 24}
                      stroke={buildConfig.defaultMarkerColor}
                      strokeWidth={2}
                    />
                  )}
                  {showEta && (
                    <text
                      x={toX(visiblePred.predictedX)}
                      y={toY(visiblePred.predictedY) - 32}
                      textAnchor="middle"
                      fill="#f8fafc"
                      fontSize={12}
                      fontWeight={600}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      ~{visiblePred.estimatedSeconds.toFixed(1)}s
                      {visiblePred.confidence === 'LOW' ? ' (?)' : ''}
                    </text>
                  )}
                </g>
              )}

              {/* Current ball position */}
              {currentBall && (
                <g transform={`translate(${toX(currentBall.x)}, ${toY(currentBall.y)})`}>
                  <circle r={9} fill="#f8fafc" stroke="#0f172a" strokeWidth={2} />
                  <path d="M 0 -9 A 9 9 0 0 1 9 0 L 0 0 Z" fill="#0d9488" />
                  <path d="M 0 9 A 9 9 0 0 1 -9 0 L 0 0 Z" fill="#f59e0b" />
                </g>
              )}
            </svg>

            {/* Playback scrubber */}
            <div className="px-4 py-3 border-t border-slate-800 flex items-center gap-3">
              <button
                onClick={() => {
                  if (tickIndex >= maxTickIdx) {
                    setTickIndex(0);
                  }
                  setPlaying((p) => !p);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-white hover:bg-slate-100 rounded-md cursor-pointer shrink-0"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? 'Pause' : 'Play'}
              </button>
              <button
                onClick={() => {
                  setPlaying(false);
                  setTickIndex(0);
                }}
                aria-label="Reset playback"
                className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={0}
                max={maxTickIdx}
                value={tickIndex}
                onChange={(e) => {
                  setPlaying(false);
                  setTickIndex(Number(e.target.value));
                }}
                className="flex-1 accent-teal-500 cursor-pointer"
              />
            </div>
          </div>

          {/* Readout strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-white p-4">
              <div className="text-xs text-slate-500">Motion Model</div>
              <div className="mt-1 text-xs font-mono font-semibold text-slate-900 truncate">
                {pred?.motionModel ?? 'INSUFFICIENT_DATA'}
              </div>
            </div>
            <div className="bg-white p-4">
              <div className="text-xs text-slate-500">Fitted Gravity</div>
              <div className="mt-1 text-sm font-mono font-semibold text-slate-900 tabular-nums">
                {pred?.valid ? `${pred.fittedGravity.toFixed(4)} /t²` : '—'}
                <span className="ml-1 text-[11px] font-normal text-slate-400">
                  (true {scenario.gravity})
                </span>
              </div>
            </div>
            <div className="bg-white p-4">
              <div className="text-xs text-slate-500">Confidence</div>
              <div className="mt-1 text-sm font-mono font-semibold text-slate-900">
                {pred?.confidence ?? 'NONE'}
                <span className="ml-1.5 text-[11px] font-normal text-slate-400 tabular-nums">
                  err {pred ? pred.fitResidual.toFixed(3) : '—'}
                </span>
              </div>
            </div>
            <div className="bg-white p-4">
              <div className="text-xs text-slate-500">Landing Error</div>
              <div className="mt-1 text-sm font-mono font-semibold text-slate-900 tabular-nums">
                {liveError !== null ? `${liveError.toFixed(2)} blocks` : 'Hidden (<4 samples)'}
              </div>
            </div>
          </div>
        </div>

        {/* Visual Overlay Config Controls (synced into exported ModConfig defaults) */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <h2
              className="text-base font-semibold text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Overlay Defaults
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Changes preview live and also become the default values inside the exported{' '}
              <span className="font-mono">ModConfig.java</span>.
            </p>
          </div>

          <div className="space-y-2.5 text-sm">
            {[
              { label: 'Landing Circle', checked: showMarker, set: setShowMarker },
              { label: 'Vertical Center Pin', checked: showPin, set: setShowPin },
              { label: 'Trajectory Arc', checked: showArc, set: setShowArc },
              { label: 'Estimated Time (~s)', checked: showEta, set: setShowEta },
              { label: 'Hide Low-Confidence Markers', checked: hideLowConf, set: setHideLowConf },
            ].map((toggle) => (
              <label
                key={toggle.label}
                className="flex items-center justify-between gap-3 py-1 cursor-pointer"
              >
                <span className="text-slate-700 text-xs font-medium">{toggle.label}</span>
                <input
                  type="checkbox"
                  checked={toggle.checked}
                  onChange={(e) => toggle.set(e.target.checked)}
                  className="w-4 h-4 accent-teal-600 rounded cursor-pointer"
                />
              </label>
            ))}
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5">
                <span className="text-slate-600 font-medium">Marker Color</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={buildConfig.defaultMarkerColor}
                    onChange={(e) =>
                      onChangeBuildConfig({ ...buildConfig, defaultMarkerColor: e.target.value })
                    }
                    className="w-8 h-8 rounded border border-slate-200 cursor-pointer bg-transparent"
                  />
                  <span className="font-mono text-slate-700 uppercase">
                    {buildConfig.defaultMarkerColor}
                  </span>
                </div>
              </label>
              <label className="space-y-1.5">
                <span className="text-slate-600 font-medium">Arc Color</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={buildConfig.defaultArcColor}
                    onChange={(e) =>
                      onChangeBuildConfig({ ...buildConfig, defaultArcColor: e.target.value })
                    }
                    className="w-8 h-8 rounded border border-slate-200 cursor-pointer bg-transparent"
                  />
                  <span className="font-mono text-slate-700 uppercase">
                    {buildConfig.defaultArcColor}
                  </span>
                </div>
              </label>
            </div>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-slate-600 font-medium">
                <span>Marker Radius</span>
                <span className="font-mono tabular-nums">
                  {buildConfig.defaultMarkerRadius.toFixed(2)} blocks
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.4}
                step={0.05}
                value={buildConfig.defaultMarkerRadius}
                onChange={(e) =>
                  onChangeBuildConfig({
                    ...buildConfig,
                    defaultMarkerRadius: Number(e.target.value),
                  })
                }
                className="w-full accent-teal-600 cursor-pointer"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-slate-600 font-medium">
                <span>Marker Opacity</span>
                <span className="font-mono tabular-nums">
                  {Math.round(buildConfig.defaultMarkerOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={buildConfig.defaultMarkerOpacity}
                onChange={(e) =>
                  onChangeBuildConfig({
                    ...buildConfig,
                    defaultMarkerOpacity: Number(e.target.value),
                  })
                }
                className="w-full accent-teal-600 cursor-pointer"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-slate-600 font-medium">
                <span>Arc Opacity</span>
                <span className="font-mono tabular-nums">
                  {Math.round(buildConfig.defaultArcOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={buildConfig.defaultArcOpacity}
                onChange={(e) =>
                  onChangeBuildConfig({
                    ...buildConfig,
                    defaultArcOpacity: Number(e.target.value),
                  })
                }
                className="w-full accent-teal-600 cursor-pointer"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
