// Synthetic lab for the proposed metabolic controller.
//
// This is NOT a live DSH controller and NOT empirical evidence. It tests whether
// an online Bayesian burn model, an uncertainty-derived reserve floor, and an
// interval budget stay numerically stable when task demand, team size, and
// error rate change. The true burn function below is deliberately synthetic.

const FEATURES = Object.freeze([
  'intercept',
  'pressure',
  'previousBurn',
  'teamLoad',
  'taskLoad',
  'errorRate',
]);
const DIM = FEATURES.length;

function mulberry32(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  let u = 0;
  let v = 0;
  while (u === 0) u = random();
  while (v === 0) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const dot = (left, right) => left.reduce((sum, value, index) => sum + value * right[index], 0);

function quadratic(x, matrix) {
  let total = 0;
  for (let row = 0; row < x.length; row += 1) {
    for (let column = 0; column < x.length; column += 1) {
      total += x[row] * matrix[row][column] * x[column];
    }
  }
  return total;
}

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

class AdaptiveBurnModel {
  constructor(options = {}) {
    // No hand-set behavioral weights: every coefficient starts at zero and is
    // learned from observations. The prior only says "unknown", not "budget".
    this.beta = [...(options.priorBeta ?? Array(DIM).fill(0))];
    this.P = Array.from({ length: DIM }, (_, row) =>
      Array.from({ length: DIM }, (_, column) => (row === column ? 0.01 : 0)));
    this.noise = options.initialNoise ?? 1e-4;
    this.lambda = options.lambda ?? 0.97;
    this.processNoise = options.processNoise ?? 1e-6;
    this.z = options.z ?? 1.645;
    this.count = 0;
  }

  predict(x) {
    const mu = dot(this.beta, x);
    const variance = Math.max(1e-12, this.noise + quadratic(x, this.P));
    const sd = Math.sqrt(variance);
    return {
      mu,
      sd,
      lo: Math.max(0, mu - this.z * sd),
      hi: Math.max(0, mu + this.z * sd),
    };
  }

  update(x, target) {
    const prediction = this.predict(x);
    const residual = target - prediction.mu;

    for (let row = 0; row < DIM; row += 1) {
      for (let column = 0; column < DIM; column += 1) {
        this.P[row][column] /= this.lambda;
      }
      this.P[row][row] += this.processNoise;
    }

    const Px = this.P.map((row) => dot(row, x));
    const denominator = this.noise + dot(x, Px);
    const gain = Px.map((value) => value / denominator);
    this.beta = this.beta.map((value, index) => value + gain[index] * residual);

    for (let row = 0; row < DIM; row += 1) {
      for (let column = 0; column < DIM; column += 1) {
        this.P[row][column] -= gain[row] * Px[column];
      }
    }
    for (let row = 0; row < DIM; row += 1) {
      for (let column = row + 1; column < DIM; column += 1) {
        const symmetric = (this.P[row][column] + this.P[column][row]) / 2;
        this.P[row][column] = symmetric;
        this.P[column][row] = symmetric;
      }
    }

    this.noise = Math.max(1e-6, this.lambda * this.noise + (1 - this.lambda) * residual * residual);
    this.count += 1;
    return { prediction, residual };
  }
}

function drawFeatureState(step, random, scenario) {
  const progress = step / scenario.steps;
  const taskShift = step >= scenario.taskShiftAt
    ? 0.35 * (1 - Math.exp(-(step - scenario.taskShiftAt) / 18))
    : 0;
  const teamSurge = step >= scenario.teamSurgeAt
    ? 0.45 * (1 - Math.exp(-(step - scenario.teamSurgeAt) / 12))
    : 0;
  const taskLoad = clamp(0.28 + 0.12 * Math.sin(step / 17) + taskShift, 0, 1);
  const teamLoad = clamp(0.12 + 0.06 * Math.sin(step / 23 + 1) + teamSurge, 0, 1);
  const errorRate = clamp(0.02 + 0.03 * Math.abs(Math.sin(step / 11)) + 0.015 * random(), 0, 0.4);
  return { taskLoad, teamLoad, errorRate, progress };
}

function simulate(scenario) {
  const random = mulberry32(scenario.seed);
  const model = new AdaptiveBurnModel({ lambda: 0.97 });
  const trueBeta = scenario.trueBeta;
  let pressure = scenario.initialPressure;
  let previousBurn = scenario.initialBurn;
  let errorRate = 0;
  let compactions = 0;
  let warmup = 30;
  let covered = 0;
  let observed = 0;
  let coveredAfterShift = 0;
  let observedAfterShift = 0;
  let stateCounts = { green: 0, yellow: 0, red: 0 };
  let minReserve = 1;
  let minFloor = 1;
  let maxFloor = 0;
  let minHeadroom = 1;
  const floors = [];
  const states = [];

  for (let step = 0; step < scenario.steps; step += 1) {
    const featureState = drawFeatureState(step, random, scenario);
    errorRate = clamp(0.55 * errorRate + 0.35 * featureState.errorRate + 0.015 * Math.abs(gaussian(random)), 0, 0.5);
    const x = [1, pressure, previousBurn, featureState.teamLoad, featureState.taskLoad, errorRate];
    const prediction = model.predict(x);
    const reserve = 1 - pressure;
    // Dynamic floor: the upper bound of what the next step may consume. It is
    // recomputed from the current features and posterior uncertainty every
    // step; there is no fixed percentage or quota. If the next step is more
    // expensive than the model believes, the current reserve is already too low.
    const floor = prediction.hi;
    const nextReserveLo = reserve - prediction.hi;
    const nextReserveHi = reserve - prediction.lo;
    let state = 'green';
    if (nextReserveHi < floor) state = 'red';
    else if (nextReserveLo < floor) state = 'yellow';
    const headroom = reserve - floor;
    const turnsToFloor = prediction.hi > 0
      ? [headroom / prediction.hi, headroom / Math.max(prediction.lo, 1e-6)]
      : [Infinity, Infinity];

    const baseBurn = dot(trueBeta, x);
    const burn = Math.max(0.002, baseBurn + scenario.noise * gaussian(random));
    const observedPrediction = prediction;
    if (step >= warmup) {
      observed += 1;
      if (burn >= observedPrediction.lo && burn <= observedPrediction.hi) covered += 1;
      if (step >= scenario.taskShiftAt) {
        observedAfterShift += 1;
        if (burn >= observedPrediction.lo && burn <= observedPrediction.hi) coveredAfterShift += 1;
      }
    }
    stateCounts[state] += 1;
    states.push(state);
    minReserve = Math.min(minReserve, reserve);
    minFloor = Math.min(minFloor, floor);
    maxFloor = Math.max(maxFloor, floor);
    minHeadroom = Math.min(minHeadroom, headroom);
    floors.push(floor);

    model.update(x, burn);
    pressure += burn;
    if (pressure > scenario.compactionAt) {
      pressure = scenario.afterCompactionPressure;
      compactions += 1;
    }
    previousBurn = burn;
  }

  const weightError = model.beta.reduce((sum, value, index) => sum + Math.abs(value - trueBeta[index]), 0) / DIM;
  return {
    name: scenario.name,
    steps: scenario.steps,
    trueBeta,
    learnedBeta: model.beta.map((value) => Number(value.toFixed(4))),
    meanAbsoluteWeightError: Number(weightError.toFixed(4)),
    coverage: observed > 0 ? Number((covered / observed).toFixed(3)) : null,
    coverageAfterShift: observedAfterShift > 0 ? Number((coveredAfterShift / observedAfterShift).toFixed(3)) : null,
    stateCounts,
    floorRange: [Number(minFloor.toFixed(3)), Number(maxFloor.toFixed(3))],
    minReserve: Number(minReserve.toFixed(3)),
    minHeadroom: Number(minHeadroom.toFixed(3)),
    compactions,
    finalForecast: model.predict([
      1, pressure, previousBurn, 0.3, 0.4, errorRate,
    ]),
  };
}

const scenarios = [
  {
    name: 'model-A-large-window',
    seed: 20261231,
    steps: 260,
    trueBeta: [0.008, 0.02, 0.18, 0.05, 0.07, 0.04],
    noise: 0.003,
    initialPressure: 0.28,
    initialBurn: 0.04,
    compactionAt: 0.9,
    afterCompactionPressure: 0.25,
    taskShiftAt: 110,
    teamSurgeAt: 180,
  },
  {
    name: 'model-B-small-window',
    seed: 20261232,
    steps: 260,
    trueBeta: [0.02, 0.05, 0.22, 0.09, 0.03, 0.06],
    noise: 0.004,
    initialPressure: 0.3,
    initialBurn: 0.06,
    compactionAt: 0.9,
    afterCompactionPressure: 0.25,
    taskShiftAt: 110,
    teamSurgeAt: 180,
  },
];

const results = scenarios.map(simulate);
for (const result of results) {
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}
