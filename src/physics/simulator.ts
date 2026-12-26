/**
 * Exact TypeScript mirror of BallMovementTracker.java + LandingPredictor.java.
 * Lets users exercise the mod's real prediction mathematics interactively in the browser.
 */

export type MotionModel =
  | 'INSUFFICIENT_DATA'
  | 'BALLISTIC_CONSTANT_G'
  | 'DRAG_DAMPED'
  | 'LINEAR_OR_CUSTOM'
  | 'DISCONTINUOUS';

export type Confidence = 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH';

export type UpdateEvent =
  | 'SAMPLE_RECORDED'
  | 'DUPLICATE_IGNORED'
  | 'BOUNCE_RESET'
  | 'TELEPORT_RESET'
  | 'SETTLED';

export interface SimScenario {
  id: string;
  label: string;
  description: string;
  gravity: number; // blocks/tick^2 (negative downward)
  drag: number; // per-tick fractional decay
  vx0: number;
  vy0: number;
  startY: number;
  packetInterval: number; // 1 = smooth, 2-3 = irregular server updates
  jitter: number; // blocks noise
  terrain: 'flat' | 'stepped' | 'slope';
}

export const SIM_SCENARIOS: SimScenario[] = [
  {
    id: 'low-g-flat',
    label: 'Floaty Beach Arc',
    description: 'Low non-vanilla gravity (-0.042/t²) across flat sand with 2-tick server updates.',
    gravity: -0.042,
    drag: 0.008,
    vx0: 0.24,
    vy0: 0.62,
    startY: 1.2,
    packetInterval: 2,
    jitter: 0.02,
    terrain: 'flat',
  },
  {
    id: 'vanilla-stepped',
    label: 'Stepped Terrace',
    description: 'Higher gravity (-0.068/t²) arcing onto an elevated +2.0 block boardwalk step.',
    gravity: -0.068,
    drag: 0.0,
    vx0: 0.22,
    vy0: 0.72,
    startY: 1.0,
    packetInterval: 1,
    jitter: 0.01,
    terrain: 'stepped',
  },
  {
    id: 'drag-slope',
    label: 'Drag-Damped Slope',
    description: 'Air-dragged bounce (3.2%/t decay) over sloped beach terrain with packet jitter.',
    gravity: -0.052,
    drag: 0.032,
    vx0: 0.34,
    vy0: 0.66,
    startY: 1.5,
    packetInterval: 3,
    jitter: 0.04,
    terrain: 'slope',
  },
  {
    id: 'heavy-drop',
    label: 'Vanilla-Like Projectile',
    description: 'Classic Minecraft gravity (-0.08/t²) with crisp 1-tick updates.',
    gravity: -0.08,
    drag: 0.01,
    vx0: 0.25,
    vy0: 0.78,
    startY: 1.1,
    packetInterval: 1,
    jitter: 0.0,
    terrain: 'flat',
  },
];

export interface SamplePoint {
  tick: number;
  x: number;
  y: number;
}

export interface PredictionSnapshot {
  valid: boolean;
  confidence: Confidence;
  predictedX: number;
  predictedY: number;
  estimatedTicks: number;
  estimatedSeconds: number;
  motionModel: MotionModel;
  fittedGravity: number;
  fitResidual: number;
  arcPoints: Array<{ x: number; y: number }>;
}

export interface SimulationOutput {
  truePath: SamplePoint[];
  observedSamples: SamplePoint[];
  predictionsByTick: Array<{ tick: number; pred: PredictionSnapshot }>;
  actualLanding: { x: number; y: number; tick: number };
  finalErrorBlocks: number;
  terrainPoints: Array<{ x: number; y: number }>;
  bounceTick: number | null;
}

export function sampleTerrainY(terrain: SimScenario['terrain'], x: number): number {
  if (terrain === 'stepped') {
    if (x >= 11) return 2.0;
    if (x >= 6.5) return 1.0;
    return 0.0;
  }
  if (terrain === 'slope') {
    if (x <= 3) return 0.0;
    return Math.min(2.4, (x - 3) * 0.2);
  }
  return 0.0;
}

function det3(
  a: number,
  b: number,
  c: number,
  d: number,
  e: number,
  f: number,
  g: number,
  h: number,
  i: number
): number {
  return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
}

function seededNoise(tick: number): number {
  const s = Math.sin(tick * 12.9898 + 78.233) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

class MiniTracker {
  private readonly capacity = 24;
  private ticks: number[] = [];
  private xs: number[] = [];
  private ys: number[] = [];
  public vx = 0;
  public vy = 0;
  public estimatedGravity = -0.04;
  public estimatedDrag = 0;
  public fitResidual = 1;
  public motionModel: MotionModel = 'INSUFFICIENT_DATA';
  public lastX = 0;
  public lastY = 0;

  public get sampleCount(): number {
    return this.xs.length;
  }

  public addSample(tick: number, x: number, y: number): UpdateEvent {
    if (this.xs.length === 0) {
      this.push(tick, x, y);
      this.lastX = x;
      this.lastY = y;
      return 'SAMPLE_RECORDED';
    }
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    if (dx * dx + dy * dy < 1e-8) {
      return 'DUPLICATE_IGNORED';
    }
    this.push(tick, x, y);
    this.lastX = x;
    this.lastY = y;
    this.fit();
    return 'SAMPLE_RECORDED';
  }

  private push(tick: number, x: number, y: number): void {
    this.ticks.push(tick);
    this.xs.push(x);
    this.ys.push(y);
    if (this.ticks.length > this.capacity) {
      this.ticks.shift();
      this.xs.shift();
      this.ys.shift();
    }
  }

  private fit(): void {
    const count = this.xs.length;
    if (count < 3) {
      this.motionModel = 'INSUFFICIENT_DATA';
      this.fitResidual = 1;
      return;
    }
    const n = Math.min(count, 10);
    const start = count - n;
    const tEnd = this.ticks[count - 1];

    let sum1 = n;
    let sumT = 0,
      sumT2 = 0,
      sumT3 = 0,
      sumT4 = 0;
    let sumX = 0,
      sumTX = 0;
    let sumY = 0,
      sumTY = 0,
      sumT2Y = 0;

    for (let i = 0; i < n; i++) {
      const idx = start + i;
      const dt = this.ticks[idx] - tEnd;
      const dt2 = dt * dt;
      const dt3 = dt2 * dt;
      const dt4 = dt2 * dt2;
      sumT += dt;
      sumT2 += dt2;
      sumT3 += dt3;
      sumT4 += dt4;
      sumX += this.xs[idx];
      sumTX += dt * this.xs[idx];
      sumY += this.ys[idx];
      sumTY += dt * this.ys[idx];
      sumT2Y += dt2 * this.ys[idx];
    }

    const denomLin = sum1 * sumT2 - sumT * sumT;
    if (Math.abs(denomLin) < 1e-6) {
      this.motionModel = 'INSUFFICIENT_DATA';
      return;
    }
    this.vx = (sum1 * sumTX - sumT * sumX) / denomLin;
    const xIntercept = (sumX - this.vx * sumT) / sum1;

    const det = det3(sum1, sumT, sumT2, sumT, sumT2, sumT3, sumT2, sumT3, sumT4);
    let c0 = this.ys[count - 1];
    let c1 = (sum1 * sumTY - sumT * sumY) / denomLin;
    let c2 = 0;
    let quadSolved = false;

    if (n >= 4 && Math.abs(det) > 1e-5) {
      const candC0 = det3(sumY, sumT, sumT2, sumTY, sumT2, sumT3, sumT2Y, sumT3, sumT4) / det;
      const candC1 = det3(sum1, sumY, sumT2, sumT, sumTY, sumT3, sumT2, sumT2Y, sumT4) / det;
      const candC2 = det3(sum1, sumT, sumY, sumT, sumT2, sumTY, sumT2, sumT3, sumT2Y) / det;
      const candG = 2 * candC2;
      if (candG < -0.004 && candG > -0.25) {
        c0 = candC0;
        c1 = candC1;
        c2 = candC2;
        quadSolved = true;
      }
    }

    let errSq = 0;
    for (let i = 0; i < n; i++) {
      const idx = start + i;
      const dt = this.ticks[idx] - tEnd;
      const ex = this.xs[idx] - (xIntercept + this.vx * dt);
      const ey = this.ys[idx] - (c0 + c1 * dt + c2 * dt * dt);
      errSq += ex * ex + ey * ey;
    }
    this.fitResidual = Math.sqrt(errSq / n);

    this.estimatedDrag = 0;
    if (n >= 6) {
      const dt1 = Math.max(1, this.ticks[start + 1] - this.ticks[start]);
      const dt2 = Math.max(1, this.ticks[count - 1] - this.ticks[count - 2]);
      const s1 = Math.abs(this.xs[start + 1] - this.xs[start]) / dt1;
      const s2 = Math.abs(this.xs[count - 1] - this.xs[count - 2]) / dt2;
      const elapsed = Math.max(1, this.ticks[count - 1] - this.ticks[start]);
      if (s1 > 0.05 && s2 < s1) {
        const decay = 1 - Math.pow(s2 / s1, 1 / elapsed);
        if (decay >= 0 && decay < 0.12) {
          this.estimatedDrag = decay;
        }
      }
    }

    if (quadSolved) {
      this.vy = c1;
      this.estimatedGravity = 2 * c2;
      this.motionModel =
        this.estimatedDrag > 0.015 && this.fitResidual > 0.04 ? 'DRAG_DAMPED' : 'BALLISTIC_CONSTANT_G';
    } else {
      this.vy = c1;
      this.motionModel = n >= 4 ? 'LINEAR_OR_CUSTOM' : 'INSUFFICIENT_DATA';
    }
  }
}

function predictFromTracker(tracker: MiniTracker, terrain: SimScenario['terrain']): PredictionSnapshot {
  if (tracker.sampleCount < 4 || tracker.motionModel === 'INSUFFICIENT_DATA') {
    return {
      valid: false,
      confidence: 'NONE',
      predictedX: 0,
      predictedY: 0,
      estimatedTicks: 0,
      estimatedSeconds: 0,
      motionModel: tracker.motionModel,
      fittedGravity: tracker.estimatedGravity,
      fitResidual: tracker.fitResidual,
      arcPoints: [],
    };
  }

  let x = tracker.lastX;
  let y = tracker.lastY;
  let vx = tracker.vx;
  let vy = tracker.vy;
  const g = tracker.motionModel === 'LINEAR_OR_CUSTOM' ? -0.04 : tracker.estimatedGravity;
  const step = 0.25;
  const dragFactor =
    tracker.motionModel === 'DRAG_DAMPED' ? Math.pow(1 - tracker.estimatedDrag, step) : 1;

  const arcPoints: Array<{ x: number; y: number }> = [{ x, y }];
  let t = 0;
  let prevX = x;
  let stride = 0;

  while (t < 160) {
    const nextVx = vx * dragFactor;
    const nextVy = (vy + g * step) * dragFactor;
    const nextX = x + ((vx + nextVx) * 0.5) * step;
    const nextY = y + ((vy + nextVy) * 0.5) * step;
    const groundY = sampleTerrainY(terrain, nextX);

    if (nextY <= groundY && nextVy <= 0) {
      const denom = y - nextY;
      const frac = denom > 1e-6 ? Math.max(0, Math.min(1, (y - groundY) / denom)) : 1;
      const landX = prevX + (nextX - prevX) * frac;
      const landY = sampleTerrainY(terrain, landX);
      const landT = t + step * frac;
      arcPoints.push({ x: landX, y: landY });

      let confidence: Confidence = 'LOW';
      if (tracker.motionModel !== 'LINEAR_OR_CUSTOM') {
        if (tracker.sampleCount >= 7 && tracker.fitResidual < 0.045 && landT < 90) {
          confidence = 'HIGH';
        } else if (tracker.sampleCount >= 5 && tracker.fitResidual < 0.14) {
          confidence = 'MEDIUM';
        }
      }

      return {
        valid: true,
        confidence,
        predictedX: landX,
        predictedY: landY,
        estimatedTicks: landT,
        estimatedSeconds: landT / 20,
        motionModel: tracker.motionModel,
        fittedGravity: g,
        fitResidual: tracker.fitResidual,
        arcPoints,
      };
    }

    stride++;
    if (stride % 3 === 0) {
      arcPoints.push({ x: nextX, y: nextY });
    }
    prevX = x;
    x = nextX;
    y = nextY;
    vx = nextVx;
    vy = nextVy;
    t += step;
  }

  return {
    valid: false,
    confidence: 'NONE',
    predictedX: 0,
    predictedY: 0,
    estimatedTicks: 0,
    estimatedSeconds: 0,
    motionModel: tracker.motionModel,
    fittedGravity: g,
    fitResidual: tracker.fitResidual,
    arcPoints: [],
  };
}

export function runBallSimulation(scenario: SimScenario): SimulationOutput {
  const truePath: SamplePoint[] = [];
  const observedSamples: SamplePoint[] = [];
  const predictionsByTick: Array<{ tick: number; pred: PredictionSnapshot }> = [];
  const tracker = new MiniTracker();

  let x = 1.0;
  let y = scenario.startY;
  let vx = scenario.vx0;
  let vy = scenario.vy0;
  let actualLanding = { x, y: sampleTerrainY(scenario.terrain, x), tick: 0 };

  let lastSentX = x;
  let lastSentY = y;

  for (let tick = 0; tick < 120; tick++) {
    truePath.push({ tick, x, y });

    if (tick % scenario.packetInterval === 0 || tick === 0) {
      lastSentX = x + seededNoise(tick * 3 + 1) * scenario.jitter;
      lastSentY = y + seededNoise(tick * 7 + 5) * scenario.jitter;
    }

    const evt = tracker.addSample(tick, lastSentX, lastSentY);
    if (evt === 'SAMPLE_RECORDED') {
      observedSamples.push({ tick, x: lastSentX, y: lastSentY });
    }
    predictionsByTick.push({ tick, pred: predictFromTracker(tracker, scenario.terrain) });

    const nextVx = vx * (1 - scenario.drag);
    const nextVy = (vy + scenario.gravity) * (1 - scenario.drag);
    const nextX = x + (vx + nextVx) * 0.5;
    const nextY = y + (vy + nextVy) * 0.5;
    const groundY = sampleTerrainY(scenario.terrain, nextX);

    if (nextY <= groundY && nextVy <= 0) {
      const denom = y - nextY;
      const frac = denom > 1e-6 ? Math.max(0, Math.min(1, (y - groundY) / denom)) : 1;
      const landX = x + (nextX - x) * frac;
      const landY = sampleTerrainY(scenario.terrain, landX);
      actualLanding = { x: landX, y: landY, tick: tick + frac };
      truePath.push({ tick: tick + frac, x: landX, y: landY });
      break;
    }

    x = nextX;
    y = nextY;
    vx = nextVx;
    vy = nextVy;
  }

  const terrainPoints: Array<{ x: number; y: number }> = [];
  const maxX = Math.max(16, Math.ceil(actualLanding.x + 3));
  for (let px = 0; px <= maxX; px += 0.25) {
    terrainPoints.push({ x: px, y: sampleTerrainY(scenario.terrain, px) });
  }

  // Evaluate error at mid-flight prediction
  const validPreds = predictionsByTick.filter((p) => p.pred.valid);
  const samplePred = validPreds[Math.floor(validPreds.length * 0.6)]?.pred;
  const finalErrorBlocks = samplePred
    ? Math.abs(samplePred.predictedX - actualLanding.x)
    : 0;

  return {
    truePath,
    observedSamples,
    predictionsByTick,
    actualLanding,
    finalErrorBlocks,
    terrainPoints,
    bounceTick: null,
  };
}
