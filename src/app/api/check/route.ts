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

export async function GET() {
  const today = getTodayET();

  // Fetch VIX and ES futures in parallel
  const [vixResult, esResult] = await Promise.allSettled([
    fetchYahoo('^VIX'),
    fetchYahoo('ES=F'),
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

  // Calendar checks
  const events = SCHEDULED_EVENTS[today] || [];
  const opex = isOpExWeek();
  const fomc = isFomcWindow(today);

  // Build checks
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

  return NextResponse.json({ verdict, verdictLabel, verdictSub, checks, today, vix, es });
}
