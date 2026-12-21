/**
 * 1. Deterministic PRNG & Box-Muller Normal Generator
 *    So the 6 GBM regimes are reproducible and match the requested market types.
 */
function createRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function randn(rng) {
  const u1 = Math.max(rng(), 1e-7);
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

/**
 * 2. GBM Dataset Generator (24 bars: t = 0..24 => 24 returns)
 *    dS/S = mu * dt + sigma * sqrt(dt) * Z
 */
function generateGBM({ seed, s0, mu, sigma, volBase, volNoise, dt = 1 / 24, n = 24 }) {
  const rng = createRng(seed);
  const closes = [s0];
  const volumes = [];
  let s = s0;

  for (let i = 0; i < n; i++) {
    const z = randn(rng);
    const ret = (mu - 0.5 * sigma * sigma) * dt + sigma * Math.sqrt(dt) * z;
    s = s * Math.exp(ret);
    closes.push(Number(s.toFixed(2)));

    // Volume loosely correlated with absolute price shock
    const shock = Math.abs(z);
    const v = Math.max(10, volBase * (0.65 + 0.7 * shock + volNoise * rng()));
    volumes.push(Math.round(v));
  }
  return { closes, volumes };
}

/**
 * 6 Dataset Combinations (3 Tickers x 2 Windows):
 *  - 상승장 (Uptrend):      AAPL_M / 1H
 *  - 폭등장 (Hyper Rally):  BTC_M  / 1D
 *  - 하락장 (Downtrend):    KOSPI_M/ 1H
 *  - 폭락장 (Crash):        BTC_M  / 1H
 *  - 횡보장 1 (Sideways A): AAPL_M / 1D
 *  - 횡보장 2 (Sideways B): KOSPI_M/ 1D
 */
const DATASETS = {
  'AAPL_M_1H': {
    label: '상승장 · UPTREND',
    badgeColor: '#16a34a',
    ...generateGBM({ seed: 101, s0: 190, mu: 0.14, sigma: 0.08, volBase: 1200, volNoise: 0.9 })
  },
  'AAPL_M_1D': {
    label: '횡보장 1 · SIDEWAYS',
    badgeColor: '#f4b41a',
    ...generateGBM({ seed: 202, s0: 190, mu: 0.005, sigma: 0.07, volBase: 4500, volNoise: 1.1 })
  },
  'BTC_M_1H': {
    label: '폭락장 · CRASH',
    badgeColor: '#e53945',
    ...generateGBM({ seed: 303, s0: 68000, mu: -0.34, sigma: 0.16, volBase: 8200, volNoise: 1.5 })
  },
  'BTC_M_1D': {
    label: '폭등장 · HYPER RALLY',
    badgeColor: '#16a34a',
    ...generateGBM({ seed: 404, s0: 62000, mu: 0.42, sigma: 0.19, volBase: 15000, volNoise: 1.4 })
  },
  'KOSPI_M_1H': {
    label: '하락장 · DOWNTREND',
    badgeColor: '#e53945',
    ...generateGBM({ seed: 505, s0: 2650, mu: -0.15, sigma: 0.075, volBase: 3100, volNoise: 0.8 })
  },
  'KOSPI_M_1D': {
    label: '횡보장 2 · CHOPPY RANGE',
    badgeColor: '#f4b41a',
    ...generateGBM({ seed: 606, s0: 2650, mu: 0.01, sigma: 0.11, volBase: 6200, volNoise: 1.2 })
  }
};

// Classic 777 Slot Symbols & Outcome Mapping
const SYMBOLS = ['7', '💎', '🔔', '🍒', '🍋'];
function pickReelsByOutcome(ret, pct) {
  if (ret > 0) {
    if (pct >= 0.85) return ['7', '7', '7']; // Big Win Jackpot
    if (pct >= 0.65) return ['💎', '💎', '💎']; // High Win
    if (pct >= 0.45) return ['🔔', '🔔', '🔔']; // Medium Win
    return ['🍒', '🍒', '🍒'];                  // Classic Win
  }
  if (ret === 0) return ['🍋', '🍋', '🍋'];
  // Loss: mismatched classic reels
  return pct <= 0.15 ? ['7', '🍒', '🍋'] : ['🍒', '🍋', '🔔'];
}

function renderSymbolHtml(sym) {
  return sym === '7' ? '<span class="sym-seven">7</span>' : sym;
}

// App State
let initialCapital = 10000;
let totalReplaySec = 15;
let isRunning = false;
let isPaused = false;
let timerIds = [];
let reelIntervalId = null;

// Persistent Replay Cursor State (for Pause/Resume)
let replayState = {
  index: 0,
  balance: 10000,
  peakEquity: 10000,
  maxDd: 0,
  elapsedMs: 0,
  cumSimpleRet: 0
};

// DOM References
const tickerSelect = document.getElementById('tickerSelect');
const windowSelect = document.getElementById('windowSelect');
const durationRange = document.getElementById('durationRange');
const durationVal = document.getElementById('durationVal');
const capMinus = document.getElementById('capMinus');
const capPlus = document.getElementById('capPlus');
const capDisplay = document.getElementById('capDisplay');
const runBtn = document.getElementById('runBtn');
const resetBtn = document.getElementById('resetBtn');

const lwChartContainer = document.getElementById('lwChartContainer');
const barTooltip = document.getElementById('barTooltip');
const stdReturn = document.getElementById('stdReturn');
const stdEquity = document.getElementById('stdEquity');
const stdMdd = document.getElementById('stdMdd');
const stdRelVol = document.getElementById('stdRelVol');

const reelsWrap = document.getElementById('reelsWrap');
const reelCols = Array.from(document.querySelectorAll('.reel-col'));
const slotBalance = document.getElementById('slotBalance');
const slotBet = document.getElementById('slotBet');
const betPctLabel = document.getElementById('betPctLabel');
const slotStatusBadge = document.getElementById('slotStatusBadge');
const payoutBanner = document.getElementById('payoutBanner');
const lastPayoutDesc = document.getElementById('lastPayoutDesc');
const lastPayoutAmt = document.getElementById('lastPayoutAmt');

/**
 * Tone.js Synthesizer Helpers (Always Enabled, No External URLs)
 */
let synth = null;
function ensureAudio() {
  if (typeof Tone === 'undefined') return null;
  if (Tone.context.state !== 'running') {
    Tone.start().catch(() => { });
  }
  if (!synth) {
    synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.01, decay: 0.12, sustain: 0.05, release: 0.15 }
    }).toDestination();
    synth.volume.value = -10;
  }
  return synth;
}

function playSound(type) {
  const s = ensureAudio();
  if (!s) return;
  const now = Tone.now();
  if (type === 'tick') {
    s.triggerAttackRelease('C5', '32n', now);
  } else if (type === 'win') {
    s.triggerAttackRelease(['C5', 'E5', 'G5', 'C6'], '16n', now);
  } else if (type === 'ldw') {
    s.triggerAttackRelease(['E4', 'G4'], '16n', now);
  } else if (type === 'miss') {
    s.triggerAttackRelease('A2', '16n', now);
  } else if (type === 'done') {
    s.triggerAttackRelease(['C5', 'G5', 'C6'], '8n', now);
  }
}

/**
 * Lightweight Charts Initialization (Candlestick + Single-Color Volume Histogram)
 */
let lwChart = null;
let anchorSeries = null;
let priceSeries = null;
let volumeSeries = null;
let chartResizeObserver = null;

function initChart() {
  if (chartResizeObserver) {
    chartResizeObserver.disconnect();
    chartResizeObserver = null;
  }
  if (lwChart) {
    lwChart.remove();
    lwChart = null;
  }
  const isDark = document.documentElement.classList.contains('dark');
  lwChart = LightweightCharts.createChart(lwChartContainer, {
    width: lwChartContainer.clientWidth || 300,
    height: lwChartContainer.clientHeight || 420,
    layout: {
      background: { color: isDark ? '#0e0e0e' : '#ffffff' },
      textColor: isDark ? '#f5f5f5' : '#0a0a0a'
    },
    grid: {
      vertLines: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)' },
      horzLines: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)' }
    },
    rightPriceScale: { borderColor: isDark ? '#f5f5f5' : '#0a0a0a' },
    timeScale: { borderColor: isDark ? '#f5f5f5' : '#0a0a0a' }
  });

  // Invisible anchor series to lock X-axis (all frames) and Y-axis (full price range) from t=0
  anchorSeries = lwChart.addLineSeries({
    color: 'rgba(0,0,0,0)',
    lineWidth: 1,
    priceLineVisible: false,
    lastValueVisible: false,
    crosshairMarkerVisible: false
  });

  priceSeries = lwChart.addCandlestickSeries({
    upColor: '#16a34a',
    downColor: '#e53945',
    borderUpColor: '#16a34a',
    borderDownColor: '#e53945',
    wickUpColor: '#16a34a',
    wickDownColor: '#e53945'
  });

  volumeSeries = lwChart.addHistogramSeries({
    color: 'rgba(115, 115, 115, 0.45)',
    priceFormat: { type: 'volume' },
    priceScaleId: '',
    autoscaleInfoProvider: () => prepared ? {
      priceRange: { minValue: 0, maxValue: prepared.maxVolume }
    } : null
  });

  lwChart.priceScale('right').applyOptions({
    scaleMargins: { top: 0.08, bottom: 0.25 }
  });

  volumeSeries.priceScale().applyOptions({
    scaleMargins: { top: 0.75, bottom: 0 }
  });

  if (typeof ResizeObserver !== 'undefined') {
    chartResizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!lwChart || !entry) return;
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        lwChart.applyOptions({ width: Math.floor(width), height: Math.floor(height) });
        lwChart.timeScale().fitContent();
      }
    });
    chartResizeObserver.observe(lwChartContainer);
  }
}

function applyChartTheme() {
  if (!lwChart || !priceSeries) return;
  const isDark = document.documentElement.classList.contains('dark');
  lwChart.applyOptions({
    layout: {
      background: { color: isDark ? '#0e0e0e' : '#ffffff' },
      textColor: isDark ? '#f5f5f5' : '#0a0a0a'
    },
    grid: {
      vertLines: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)' },
      horzLines: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)' }
    },
    rightPriceScale: { borderColor: isDark ? '#f5f5f5' : '#0a0a0a' },
    timeScale: { borderColor: isDark ? '#f5f5f5' : '#0a0a0a' }
  });
}



function fmtMoney(v) {
  const sign = v < 0 ? '-' : '';
  return sign + '$' + Math.round(Math.abs(v)).toLocaleString('en-US');
}

function getCurrentDatasetKey() {
  return `${tickerSelect.value}_${windowSelect.value}`;
}

let prepared = null;
let currentStep = 0;

/**
 * 3. Pre-calculate Replay Metrics (Look-ahead Normalization)
 */
function prepareReplay() {
  stopAllTimers();
  isRunning = false;
  isPaused = false;

  const key = getCurrentDatasetKey();
  const ds = DATASETS[key];
  const { closes, volumes } = ds;
  const n = volumes.length;

  const returns = [];
  for (let i = 1; i <= n; i++) {
    returns.push((closes[i] - closes[i - 1]) / closes[i - 1]);
  }

  // Dynamic per-spin bet: Win -> bet = pnl, payout = 2x bet (+pnl net); Loss -> bet = |pnl|, payout = 0 (-|pnl| net)
  const bets = returns.map((r) => Math.abs(initialCapital * r));
  const payouts = returns.map((r, idx) => (r > 0 ? bets[idx] * 2 : (r === 0 ? bets[idx] : 0)));

  const sorted = [...returns].sort((a, b) => a - b);
  const percentiles = returns.map((r) => {
    const idx = sorted.indexOf(r);
    return n > 1 ? idx / (n - 1) : 0.5;
  });

  const totalVol = volumes.reduce((a, b) => a + b, 0);
  const rawWeights = volumes.map((v) => v / totalVol);
  const clamped = rawWeights.map((w) => Math.min(Math.max(w, 0.022), 0.11));
  const clampedSum = clamped.reduce((a, b) => a + b, 0);
  // Reserve 300ms pause per bar after landing
  const pausePerBarMs = 300;
  const totalSpinMs = Math.max(4000, totalReplaySec * 1000 - n * pausePerBarMs);
  const durationsMs = clamped.map((w) => (w / clampedSum) * totalSpinMs);

  // Synthetic OHLC bars derived from close path so bar chart looks authentic
  const bars = [];
  for (let i = 1; i <= n; i++) {
    const open = closes[i - 1];
    const close = closes[i];
    const spread = Math.abs(close - open) * 0.35 + Math.max(open, close) * 0.002;
    const high = Math.max(open, close) + spread;
    const low = Math.min(open, close) - spread;
    bars.push({ open, high, low, close });
  }

  // Synthetic Unix timestamps (1H or 1D steps) for Lightweight Charts
  const stepSec = windowSelect.value === '1H' ? 3600 : 86400;
  const baseTime = Math.floor(Date.now() / 1000) - n * stepSec;
  const times = Array.from({ length: n + 1 }, (_, i) => baseTime + i * stepSec);
  const minPrice = Math.min(closes[0], ...bars.map((b) => b.low));
  const maxPrice = Math.max(closes[0], ...bars.map((b) => b.high));
  const maxVolume = Math.max(...volumes);

  prepared = {
    ...ds,
    n,
    bars,
    times,
    minPrice,
    maxPrice,
    maxVolume,
    returns,
    rawWeights,
    bets,
    payouts,
    percentiles,
    durationsMs,
    pausePerBarMs
  };

  slotBet.textContent = '$0';
  betPctLabel.textContent = 'DYNAMIC';

  resetView();
}

function stopAllTimers() {
  timerIds.forEach(clearTimeout);
  timerIds = [];
  if (reelIntervalId) {
    clearInterval(reelIntervalId);
    reelIntervalId = null;
  }
}

function setControlsLocked(locked) {
  tickerSelect.disabled = locked;
  windowSelect.disabled = locked;
  durationRange.disabled = locked;
  capMinus.disabled = locked;
  capPlus.disabled = locked;
}

function resetView() {
  stopAllTimers();
  isRunning = false;
  isPaused = false;
  currentStep = 0;

  replayState = {
    index: 0,
    balance: initialCapital,
    peakEquity: initialCapital,
    maxDd: 0,
    elapsedMs: 0,
    cumSimpleRet: 0
  };

  setControlsLocked(false);
  runBtn.textContent = 'RUN';
  runBtn.disabled = false;

  stdReturn.textContent = '0.00%';
  stdReturn.style.color = 'var(--fg)';
  stdEquity.textContent = fmtMoney(initialCapital);
  stdMdd.textContent = '0.00%';
  stdRelVol.textContent = '0.0%';
  barTooltip.textContent = `Bar 0 / ${prepared.n} · Ready`;

  slotBalance.textContent = fmtMoney(initialCapital);
  slotBet.textContent = '$0';
  betPctLabel.textContent = 'DYNAMIC';
  slotStatusBadge.textContent = 'READY';
  slotStatusBadge.style.backgroundColor = 'transparent';
  slotStatusBadge.style.color = 'var(--fg)';
  lastPayoutDesc.textContent = 'Last Spin Payout';
  lastPayoutAmt.textContent = '$0';
  lastPayoutAmt.style.color = 'var(--fg)';

  initChart();
  if (priceSeries && prepared) {
    // Lock full final-frame canvas (all timestamps + full price range) from t = 0
    const anchorData = prepared.times.map((t, idx) => ({
      time: t,
      value: idx === 0 ? prepared.minPrice : (idx === prepared.n ? prepared.maxPrice : prepared.closes[idx])
    }));
    anchorSeries.setData(anchorData);

    const s0 = prepared.closes[0];
    priceSeries.setData([{ time: prepared.times[0], open: s0, high: s0, low: s0, close: s0 }]);
    volumeSeries.setData([]);
    lwChart.timeScale().fitContent();
  }
}

function setReelSymbols(centerRow) {
  reelCols.forEach((col, i) => {
    const cells = col.querySelectorAll('.reel-cell');
    const idx = SYMBOLS.indexOf(centerRow[i]);
    cells[0].innerHTML = renderSymbolHtml(SYMBOLS[(idx + 1 + SYMBOLS.length) % SYMBOLS.length]);
    cells[1].innerHTML = renderSymbolHtml(centerRow[i]);
    cells[2].innerHTML = renderSymbolHtml(SYMBOLS[(idx + 2 + SYMBOLS.length) % SYMBOLS.length]);
  });
}

function spinReelsFrame() {
  reelCols.forEach((col) => {
    const cells = col.querySelectorAll('.reel-cell');
    cells.forEach((cell) => {
      cell.innerHTML = renderSymbolHtml(SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]);
    });
  });
}

/**
 * 5. Synchronized 10-Second Replay Loop with Pause / Resume & Real Reel Spin
 */
function toggleRunPause() {
  ensureAudio();

  // If currently playing -> PAUSE
  if (isRunning && !isPaused) {
    isPaused = true;
    stopAllTimers();
    runBtn.textContent = 'RESUME';
    slotStatusBadge.textContent = 'PAUSED';
    slotStatusBadge.style.backgroundColor = 'var(--muted)';
    slotStatusBadge.style.color = '#ffffff';
    return;
  }

  // If finished -> restart from 0
  if (replayState.index >= prepared.n) {
    resetView();
  }

  isRunning = true;
  isPaused = false;
  runBtn.textContent = 'PAUSE';
  setControlsLocked(true);

  function runBar(i) {
    if (!isRunning || isPaused) return;

    if (i >= prepared.n) {
      isRunning = false;
      isPaused = false;
      stopAllTimers();
      runBtn.textContent = 'RUN';
      setControlsLocked(false);
      slotStatusBadge.textContent = 'DONE';
      slotStatusBadge.style.backgroundColor = '#0a0a0a';
      slotStatusBadge.style.color = '#ffffff';
      playSound('done');
      return;
    }

    const dur = Math.max(120, prepared.durationsMs[i]);
    const currentBet = prepared.bets[i];
    const currentRet = prepared.returns[i];
    slotBet.textContent = fmtMoney(currentBet);
    betPctLabel.textContent = `${(currentRet * 100) >= 0 ? '+' : ''}${(currentRet * 100).toFixed(2)}%`;
    slotStatusBadge.textContent = `SPIN #${i + 1}`;
    slotStatusBadge.style.backgroundColor = 'var(--accent-yellow)';
    slotStatusBadge.style.color = '#0a0a0a';

    // Actual reel spinning frames
    if (reelIntervalId) clearInterval(reelIntervalId);
    playSound('tick');
    reelIntervalId = setInterval(spinReelsFrame, 55);

    const tid = setTimeout(() => {
      if (reelIntervalId) {
        clearInterval(reelIntervalId);
        reelIntervalId = null;
      }
      if (!isRunning || isPaused) return;

      currentStep = i + 1;
      replayState.index = currentStep;
      replayState.elapsedMs += prepared.durationsMs[i] + prepared.pausePerBarMs;

      const ret = prepared.returns[i];
      replayState.cumSimpleRet += ret;
      const bet = prepared.bets[i];
      const payout = prepared.payouts[i];
      const pct = prepared.percentiles[i];
      const relVol = prepared.rawWeights[i] * 100;

      replayState.balance = replayState.balance - bet + payout;
      const equity = initialCapital * (1 + replayState.cumSimpleRet);
      if (equity > replayState.peakEquity) replayState.peakEquity = equity;
      const dd = (equity - replayState.peakEquity) / replayState.peakEquity;
      if (dd < replayState.maxDd) replayState.maxDd = dd;

      // Update Lightweight Charts incrementally (Candlestick + Single-Color Volume)
      const t = prepared.times[currentStep];
      const bar = prepared.bars[i];
      const v = prepared.volumes[i];
      priceSeries.update({ time: t, open: bar.open, high: bar.high, low: bar.low, close: bar.close });
      volumeSeries.update({ time: t, value: v });

      // Left panel metrics
      stdReturn.textContent = `${(replayState.cumSimpleRet * 100) >= 0 ? '+' : ''}${(replayState.cumSimpleRet * 100).toFixed(2)}%`;
      stdReturn.style.color = replayState.cumSimpleRet >= 0 ? 'var(--accent-green)' : 'var(--accent-red)';
      stdEquity.textContent = fmtMoney(equity);
      stdMdd.textContent = `${(replayState.maxDd * 100).toFixed(2)}%`;
      stdRelVol.textContent = `${relVol.toFixed(1)}%`;
      barTooltip.textContent = `Bar ${currentStep}/${prepared.n} · Close ${bar.close} · ${(ret * 100).toFixed(2)}%`;

      // Right panel 3-reel landing + SFX
      setReelSymbols(pickReelsByOutcome(ret, pct));
      slotBalance.textContent = fmtMoney(replayState.balance);
      lastPayoutAmt.textContent = `+${fmtMoney(payout)}`;

      if (ret > 0) {
        lastPayoutAmt.style.color = 'var(--accent-green)';
        lastPayoutDesc.textContent = `WIN 2x! 베팅(${fmtMoney(bet)}) -> 2배 당첨`;
        payoutBanner.classList.remove('pop-win');
        void payoutBanner.offsetWidth;
        payoutBanner.classList.add('pop-win');
        playSound('win');
      } else if (ret === 0) {
        lastPayoutAmt.style.color = 'var(--fg)';
        lastPayoutDesc.textContent = `보합(0.00%): 변동 없음`;
      } else {
        lastPayoutAmt.style.color = 'var(--accent-red)';
        lastPayoutDesc.textContent = `LOSS! 베팅(${fmtMoney(bet)}) 미적중 꽝`;
        playSound('miss');
      }

      // Brief 0.3s pause after landing so user can inspect the reel result
      const pauseTid = setTimeout(() => {
        if (!isRunning || isPaused) return;
        runBar(i + 1);
      }, prepared.pausePerBarMs);
      timerIds.push(pauseTid);
    }, dur);

    timerIds.push(tid);
  }

  runBar(replayState.index);
}

// Event Bindings
tickerSelect.addEventListener('change', prepareReplay);
windowSelect.addEventListener('change', prepareReplay);
durationRange.addEventListener('input', () => {
  totalReplaySec = Number(durationRange.value);
  durationVal.textContent = `${totalReplaySec}s`;
  prepareReplay();
});
capMinus.addEventListener('click', () => {
  initialCapital = Math.max(1000, initialCapital - 1000);
  capDisplay.textContent = fmtMoney(initialCapital);
  prepareReplay();
});
capPlus.addEventListener('click', () => {
  initialCapital = Math.min(50000, initialCapital + 1000);
  capDisplay.textContent = fmtMoney(initialCapital);
  prepareReplay();
});
runBtn.addEventListener('click', toggleRunPause);
resetBtn.addEventListener('click', resetView);
window.addEventListener('resize', () => {
  if (lwChart) {
    lwChart.applyOptions({
      width: lwChartContainer.clientWidth,
      height: lwChartContainer.clientHeight
    });
  }
});

/* --- HUB DATA & RENDER --- */
let spokeData = [];

const FILTER_THEMES = {
  ai: { type: 'circle', color: '#FFB703' },
  dynamic: { type: 'triangle', color: '#1D3557' },
  static: { type: 'square', color: '#E63946' }
};

async function fetchData() {
  try {
    const response = await fetch('spoke.json');
    spokeData = await response.json();
    renderCards();
  } catch (error) {
    console.error('Error loading spoke data:', error);
  }
}

function renderCards(filter = 'all') {
  const grid = document.getElementById('card-grid');
  grid.innerHTML = '';
  const filteredData = filter === 'all' ? spokeData : spokeData.filter(item => item.filter === filter);

  filteredData.forEach((item, index) => {
    const card = document.createElement('div');
    card.className = 'bauhaus-card bauhaus-border h-full flex flex-col bg-white group';

    const theme = FILTER_THEMES[item.filter] || { type: 'square', color: '#111111' };
    const shapeType = item.type || theme.type;
    const shapeColor = item.color || theme.color;

    let shapeHtml = '';
    const shapeSize = 'w-7 h-7 sm:w-8 h-8';
    if (shapeType === 'circle') shapeHtml = `<div class="${shapeSize} rounded-full circle bauhaus-border" style="background-color: ${shapeColor}"></div>`;
    else if (shapeType === 'square') shapeHtml = `<div class="${shapeSize} square" style="background-color: ${shapeColor}"></div>`;
    else shapeHtml = `<div class="w-0 h-0 border-l-[14px] border-l-transparent border-r-[14px] border-r-transparent border-b-[24px]" style="border-bottom-color: ${shapeColor}"></div>`;

    card.innerHTML = `
            <div class="aspect-square w-full bauhaus-border border-t-0 border-l-0 border-r-0 bg-[#F5F5F5] relative overflow-hidden">
                ${item.image ? `<img src="${item.image}" class="absolute inset-0 w-full h-full object-cover grayscale opacity-80 group-hover:grayscale-0 group-hover:opacity-100 transition-all duration-500" alt="${item.title}">` : ''}
                <div class="absolute inset-0 thumb-grid"></div>
                <div class="absolute top-4 left-4 font-black text-[8px] bg-white px-1 py-0.5 border border-black z-10 uppercase tracking-tighter">0${index + 1} // ${item.repo}</div>
            </div>
            <div class="p-6 sm:p-8 flex flex-col flex-grow">
                <h3 class="text-lg sm:text-[16px] font-black mb-3 leading-[1.1] tracking-tighter">${item.title}</h3>
                <p class="text-[11px] mb-8 flex-grow leading-relaxed font-medium opacity-60">${item.description}</p>
                <div class="mt-auto pt-6 border-t-[2px] border-black border-opacity-10 flex items-center justify-between">
                    <a href="${item.url}" target="_blank" class="inline-flex items-center gap-2 group text-[10px] font-black uppercase tracking-widest hover:text-[var(--bauhaus-red)] transition-colors">
                        > VIEW PROJECT 
                    </a>
                    <div class="flex-shrink-0">${shapeHtml}</div>
                </div>
            </div>
        `;
    grid.appendChild(card);
  });
}

// Event Listeners for Filters
document.querySelectorAll('.filter-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const category = btn.dataset.category;
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    // Sync mobile dropdown
    document.getElementById('mobile-filter').value = category;

    renderCards(category);
  });
});

document.getElementById('mobile-filter').addEventListener('change', (e) => {
  const category = e.target.value;

  // Sync desktop buttons
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.category === category);
  });

  renderCards(category);
});

function toggleTheme() {
  const isDark = document.documentElement.classList.toggle('dark');
  localStorage.setItem('theme', isDark ? 'dark' : 'light');
  applyChartTheme();
}

window.addEventListener('load', () => {
  prepareReplay();
  fetchData();
});
