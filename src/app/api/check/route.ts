import { NextResponse } from 'next/server';

const FOMC_DATES = [
  '2026-01-28','2026-03-18','2026-05-06','2026-06-17',
  '2026-07-29','2026-09-16','2026-11-04','2026-12-09',
  '2027-01-27','2027-03-17','2027-05-05','2027-06-16',
];

// High-impact scheduled events — extend this list as needed
const SCHEDULED_EVENTS: Record<string, string[]> = {
  '2026-05-07': ['FOMC meeting'],
  '2026-05-09': ['CPI release (April)'],
  '2026-05-13': ['PPI release'],
  '2026-05-22': ['GDP Q1 revision'],
  '2026-06-05': ['Non-Farm Payrolls'],
  '2026-06-10': ['CPI release (May)'],
  '2026-06-17': ['FOMC meeting'],
  '2026-07-03': ['Non-Farm Payrolls'],
};

async function fetchExtendedPriceData() {
  const encoded = encodeURIComponent('^GSPC');
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encoded}?interval=1d&range=1y`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    next: { revalidate: 300 },
  });
  if (!res.ok) throw new Error(`Yahoo fetch failed for SPX`);
  return res.json();
}

async function fetchYahoo(symbol: string) {
  const encoded = encodeURIComponent(symbol);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encoded}?interval=1d&range=3d`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    next: { revalidate: 300 },
  });
  if (!res.ok) throw new Error(`Yahoo fetch failed for ${symbol}`);
  return res.json();
}

function calculateRSI(closes: number[], period: number = 14): number | null {
  if (closes.length < period + 1) return null;

  let gains = 0, losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff;
    else losses -= diff;
  }

  const avgGain = gains / period;
  const avgLoss = losses / period;
  if (avgLoss === 0) return avgGain > 0 ? 100 : 50;

  const rs = avgGain / avgLoss;
  return 100 - (100 / (1 + rs));
}

function calculateSMA(closes: number[], period: number = 20): number | null {
  if (closes.length < period) return null;
  const sum = closes.slice(-period).reduce((a, b) => a + b, 0);
  return sum / period;
}

function calculateMACD(closes: number[]): { value: number; signal: number; histogram: number } | null {
  if (closes.length < 26) return null;

  const ema12 = calculateEMA(closes, 12);
  const ema26 = calculateEMA(closes, 26);
  if (ema12 === null || ema26 === null) return null;

  const macd = ema12 - ema26;
  const signal = calculateEMA([...closes.slice(0, -26), macd], 9) || macd;

  return { value: macd, signal, histogram: macd - signal };
}

function calculateEMA(closes: number[], period: number): number | null {
  if (closes.length < period) return null;

  const multiplier = 2 / (period + 1);
  let ema = closes.slice(0, period).reduce((a, b) => a + b, 0) / period;

  for (let i = period; i < closes.length; i++) {
    ema = closes[i] * multiplier + ema * (1 - multiplier);
  }

  return ema;
}

function calculateStochastic(closes: number[], period: number = 14): { k: number; d: number } | null {
  if (closes.length < period) return null;

  const recentCloses = closes.slice(-period);
  const low = Math.min(...recentCloses);
  const high = Math.max(...recentCloses);
  const current = closes[closes.length - 1];

  const k = ((current - low) / (high - low)) * 100;

  // D = 3-period SMA of K
  let kValues = [];
  for (let i = Math.max(0, closes.length - period - 2); i < closes.length; i++) {
    const subLow = Math.min(...closes.slice(Math.max(0, i - period + 1), i + 1));
    const subHigh = Math.max(...closes.slice(Math.max(0, i - period + 1), i + 1));
    kValues.push(((closes[i] - subLow) / (subHigh - subLow)) * 100);
  }

  const d = kValues.length >= 3 ? kValues.slice(-3).reduce((a, b) => a + b) / 3 : k;

  return { k: isNaN(k) ? 50 : k, d: isNaN(d) ? 50 : d };
}

function calculateBollingerBands(closes: number[], period: number = 20): { upper: number; middle: number; lower: number; pctb: number } | null {
  if (closes.length < period) return null;

  const recentCloses = closes.slice(-period);
  const middle = recentCloses.reduce((a, b) => a + b) / period;
  const variance = recentCloses.reduce((sum, val) => sum + Math.pow(val - middle, 2), 0) / period;
  const stdDev = Math.sqrt(variance);

  const upper = middle + stdDev * 2;
  const lower = middle - stdDev * 2;
  const current = closes[closes.length - 1];
  const pctb = (current - lower) / (upper - lower) * 100;

  return { upper, middle, lower, pctb: Math.max(0, Math.min(100, pctb)) };
}

function calculateATR(closes: number[], highs: number[], lows: number[], period: number = 14): number | null {
  if (closes.length < period) return null;

  let trueRanges = [];
  for (let i = 1; i < closes.length; i++) {
    const tr = Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i] - closes[i - 1])
    );
    trueRanges.push(tr);
  }

  const atr = trueRanges.slice(-period).reduce((a, b) => a + b) / period;
  return atr;
}

function calculateADX(closes: number[], highs: number[], lows: number[], period: number = 14): number | null {
  if (closes.length < period + 1) return null;

  let plusDM = [], minusDM = [];

  for (let i = 1; i < closes.length; i++) {
    const upMove = highs[i] - highs[i - 1];
    const downMove = lows[i - 1] - lows[i];

    const plus = upMove > downMove && upMove > 0 ? upMove : 0;
    const minus = downMove > upMove && downMove > 0 ? downMove : 0;

    plusDM.push(plus);
    minusDM.push(minus);
  }

  const plusDI = (plusDM.slice(-period).reduce((a, b) => a + b) / period) / (calculateATR(closes, highs, lows, period) || 1) * 100;
  const minusDI = (minusDM.slice(-period).reduce((a, b) => a + b) / period) / (calculateATR(closes, highs, lows, period) || 1) * 100;

  const di = Math.abs(plusDI - minusDI) / (plusDI + minusDI) || 0;
  return Math.min(100, di * 100);
}

function findSupportResistance(closes: number[], lookback: number = 20): { resistance: number; support: number } | null {
  if (closes.length < lookback) return null;

  const recentData = closes.slice(-lookback);
  const resistance = Math.max(...recentData);
  const support = Math.min(...recentData);

  return { resistance, support };
}

function calculateATRPercent(closes: number[], highs: number[], lows: number[], period: number = 14): number | null {
  const atr = calculateATR(closes, highs, lows, period);
  if (!atr) return null;
  return (atr / closes[closes.length - 1]) * 100;
}

function getTodayET(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}

function isOpExWeek(): boolean {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const thirdFriday = new Date(year, month, 1);
  let fridays = 0;
  while (fridays < 3) {
    if (thirdFriday.getDay() === 5) fridays++;
    if (fridays < 3) thirdFriday.setDate(thirdFriday.getDate() + 1);
  }
  const weekStart = new Date(thirdFriday);
  weekStart.setDate(weekStart.getDate() - 2);
  const weekEnd = new Date(thirdFriday);
  weekEnd.setDate(weekEnd.getDate() + 1);
  return now >= weekStart && now <= weekEnd;
}

function isFomcWindow(today: string): { isNear: boolean; label: string } {
  for (const d of FOMC_DATES) {
    const fDate = new Date(d);
    const tDate = new Date(today);
    const diff = (fDate.getTime() - tDate.getTime()) / 86400000;
    if (diff >= 0 && diff <= 1) return { isNear: true, label: diff === 0 ? 'FOMC today' : 'FOMC tomorrow' };
  }
  return { isNear: false, label: 'No FOMC nearby' };
}

interface IndicatorData {
  rsi: number | null;
  macd: { value: number; signal: number; histogram: number } | null;
  sma: number | null;
  price: number | null;
}

interface TechScore {
  score: number;
  status: 'ok' | 'warn' | 'bad';
  rsi: number | null;
  macd: { value: number; signal: number; histogram: number } | null;
  sma: number | null;
  price: number | null;
  mas: { ema9: number | null; ema20: number | null; ema50: number | null; ema200: number | null };
  bollinger: { upper: number; middle: number; lower: number; pctb: number } | null;
  stochastic: { k: number; d: number } | null;
  adx: number | null;
  atr: number | null;
  atrPercent: number | null;
  supportResistance: { support: number; resistance: number } | null;
  volume: number | null;
  priceRange: { high52w: number; low52w: number; highRecent: number; lowRecent: number } | null;
}

async function getIndicatorData(): Promise<IndicatorData> {
  const result: IndicatorData = { rsi: null, macd: null, sma: null, price: null };

  try {
    // Fetch SPX price for the past 26 days (for MACD calculation)
    const priceData = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?interval=1d&range=1mo', {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      next: { revalidate: 300 },
    });
    if (!priceData.ok) throw new Error('Failed to fetch SPX price');

    const data = await priceData.json();
    const closes = data.chart.result[0].indicators.quote[0].close;

    // Current price
    result.price = closes[closes.length - 1];

    // Calculate RSI(14)
    result.rsi = calculateRSI(closes, 14);

    // Calculate SMA(20)
    result.sma = calculateSMA(closes, 20);

    // Calculate MACD
    result.macd = calculateMACD(closes);
  } catch {
    /* leave indicators null */
  }

  return result;
}

async function getExtendedIndicatorData(): Promise<TechScore | null> {
  try {
    // Fetch 1 year of data for comprehensive analysis
    const yearData = await fetchExtendedPriceData();
    const chart = yearData.chart.result[0];
    const closes = chart.indicators.quote[0].close;
    const highs = chart.indicators.quote[0].high;
    const lows = chart.indicators.quote[0].low;
    const volumes = chart.indicators.quote[0].volume;

    const price = closes[closes.length - 1];

    // Moving Averages
    const ema9 = calculateEMA(closes, 9);
    const ema20 = calculateEMA(closes, 20);
    const ema50 = calculateEMA(closes, 50);
    const ema200 = calculateEMA(closes, 200);

    // RSI
    const rsi = calculateRSI(closes, 14);

    // MACD
    const macd = calculateMACD(closes);

    // SMA
    const sma = calculateSMA(closes, 20);

    // Bollinger Bands
    const bollinger = calculateBollingerBands(closes, 20);

    // Stochastic
    const stochastic = calculateStochastic(closes, 14);

    // ADX
    const adx = calculateADX(closes, highs, lows, 14);

    // ATR
    const atr = calculateATR(closes, highs, lows, 14);
    const atrPercent = calculateATRPercent(closes, highs, lows, 14);

    // Support & Resistance
    const supportResistance = findSupportResistance(closes, 20);

    // Recent Volume
    const recentVolume = volumes[volumes.length - 1];

    // 52-week highs/lows
    const high52w = Math.max(...closes.slice(-252));
    const low52w = Math.min(...closes.slice(-252));
    const highRecent = Math.max(...closes.slice(-20));
    const lowRecent = Math.min(...closes.slice(-20));

    // Calculate composite score
    let totalWeight = 0;
    let weightedScore = 0;

    // RSI component (20% weight)
    if (rsi !== null) {
      let rsiComponent = 50;
      if (rsi < 30) rsiComponent = 80;
      else if (rsi < 50) rsiComponent = 60;
      else if (rsi < 70) rsiComponent = 50;
      else rsiComponent = 30;
      weightedScore += rsiComponent * 0.2;
      totalWeight += 0.2;
    }

    // MACD component (20% weight)
    if (macd !== null) {
      let macdComponent = 50;
      if (macd.value > macd.signal && macd.histogram > 0) macdComponent = 70;
      else if (macd.value < macd.signal && macd.histogram < 0) macdComponent = 30;
      weightedScore += macdComponent * 0.2;
      totalWeight += 0.2;
    }

    // SMA/EMA component (20% weight)
    if (price !== null && ema20 !== null) {
      let maComponent = 50;
      if (price > ema20 && ema50 !== null && ema20 > ema50) maComponent = 75;
      else if (price > ema20) maComponent = 60;
      else if (price < ema20 && ema50 !== null && ema20 < ema50) maComponent = 25;
      else if (price < ema20) maComponent = 40;
      weightedScore += maComponent * 0.2;
      totalWeight += 0.2;
    }

    // Stochastic component (20% weight)
    if (stochastic !== null) {
      let stochComponent = 50;
      if (stochastic.k > 80) stochComponent = 30;
      else if (stochastic.k > 70) stochComponent = 40;
      else if (stochastic.k > 50) stochComponent = 60;
      else if (stochastic.k > 30) stochComponent = 50;
      else stochComponent = 70;
      weightedScore += stochComponent * 0.2;
      totalWeight += 0.2;
    }

    // ADX component (20% weight)
    if (adx !== null) {
      let adxComponent = 50;
      if (adx > 40) adxComponent = 70;
      else if (adx > 25) adxComponent = 60;
      else adxComponent = 45;
      weightedScore += adxComponent * 0.2;
      totalWeight += 0.2;
    }

    let finalScore = totalWeight > 0 ? Math.round(weightedScore / totalWeight) : 50;
    finalScore = Math.max(0, Math.min(100, finalScore));

    const status = finalScore >= 65 ? 'ok' : finalScore >= 45 ? 'warn' : 'bad';

    return {
      score: finalScore,
      status,
      rsi,
      macd,
      sma,
      price,
      mas: { ema9, ema20, ema50, ema200 },
      bollinger,
      stochastic,
      adx,
      atr,
      atrPercent,
      supportResistance,
      volume: recentVolume,
      priceRange: { high52w, low52w, highRecent, lowRecent },
    };
  } catch (error) {
    return null;
  }
}


export async function GET() {
  const today = getTodayET();

  // Fetch VIX, ES futures, and technical indicators in parallel
  const [vixResult, esResult, techResult] = await Promise.allSettled([
    fetchYahoo('^VIX'),
    fetchYahoo('ES=F'),
    getExtendedIndicatorData(),
  ]);

  // Parse VIX
  let vix: { value: number; change: number } | null = null;
  if (vixResult.status === 'fulfilled') {
    try {
      const closes = vixResult.value.chart.result[0].indicators.quote[0].close;
      const prev = closes[closes.length - 2];
      const curr = closes[closes.length - 1];
      vix = { value: curr, change: curr - prev };
    } catch { /* leave null */ }
  }

  // Parse ES gap
  let es: { gapPct: number; prevClose: number; todayOpen: number } | null = null;
  if (esResult.status === 'fulfilled') {
    try {
      const q = esResult.value.chart.result[0].indicators.quote[0];
      const closes = q.close;
      const opens = q.open;
      const prevClose = closes[closes.length - 2];
      const todayOpen = opens[opens.length - 1];
      if (prevClose && todayOpen) {
        es = { gapPct: ((todayOpen - prevClose) / prevClose) * 100, prevClose, todayOpen };
      }
    } catch { /* leave null */ }
  }

  // Parse technical analysis
  let techScore: TechScore | null = null;
  if (techResult.status === 'fulfilled') {
    techScore = techResult.value;
  }

  // Calendar checks
  const events = SCHEDULED_EVENTS[today] || [];
  const opex = isOpExWeek();
  const fomc = isFomcWindow(today);

  // Build checks (without technical analysis)
  const checks = [
    {
      name: 'Economic calendar',
      detail: events.length > 0 ? `Events: ${events.join(', ')}` : 'No major scheduled events today',
      status: events.length > 0 ? 'bad' : 'ok',
      badge: events.length > 0 ? 'SKIP' : 'Clear',
    },
    {
      name: 'FOMC blackout',
      detail: fomc.isNear ? `${fomc.label} — high uncertainty` : 'No FOMC meeting in the next 2 days',
      status: fomc.isNear ? 'bad' : 'ok',
      badge: fomc.isNear ? 'SKIP' : 'Clear',
    },
    {
      name: 'VIX level',
      detail: vix
        ? `VIX at ${vix.value.toFixed(1)} (${vix.change >= 0 ? '+' : ''}${vix.change.toFixed(1)} vs yesterday)`
        : 'Could not fetch VIX data',
      status: vix ? (vix.value >= 25 ? 'bad' : vix.value >= 20 ? 'warn' : 'ok') : 'warn',
      badge: vix ? (vix.value >= 25 ? 'SKIP' : vix.value >= 20 ? 'CAUTION' : 'Clear') : 'N/A',
      value: vix?.value ?? null,
    },
    {
      name: 'ES futures gap',
      detail: es
        ? `Overnight gap: ${es.gapPct >= 0 ? '+' : ''}${es.gapPct.toFixed(2)}% (prev close ${es.prevClose.toFixed(0)})`
        : 'Could not fetch ES futures data',
      status: es ? (Math.abs(es.gapPct) >= 1.0 ? 'bad' : Math.abs(es.gapPct) >= 0.5 ? 'warn' : 'ok') : 'warn',
      badge: es ? (Math.abs(es.gapPct) >= 1.0 ? 'CAUTION' : Math.abs(es.gapPct) >= 0.5 ? 'CAUTION' : 'Clear') : 'N/A',
      value: es?.gapPct ?? null,
    },
    {
      name: 'OpEx week',
      detail: opex ? 'Monthly options expiration this week — elevated dealer hedging flows' : 'Not OpEx week',
      status: opex ? 'warn' : 'ok',
      badge: opex ? 'CAUTION' : 'Clear',
    },
  ];

  const skipCount = checks.filter(c => c.status === 'bad').length;
  const warnCount = checks.filter(c => c.status === 'warn').length;
  let verdict: 'go' | 'caution' | 'skip';
  let verdictLabel: string;
  let verdictSub: string;

  if (skipCount >= 1) {
    verdict = 'skip';
    verdictLabel = 'Skip today';
    verdictSub = `${skipCount} high-risk signal${skipCount > 1 ? 's' : ''} detected — do not open position`;
  } else if (warnCount >= 2) {
    verdict = 'caution';
    verdictLabel = 'Caution';
    verdictSub = `${warnCount} elevated-risk signals — trade with reduced size or skip`;
  } else {
    verdict = 'go';
    verdictLabel = 'Go';
    verdictSub = 'Conditions look favorable — bot can open position';
  }

  return NextResponse.json({ verdict, verdictLabel, verdictSub, checks, today, vix, es, techScore });
}
