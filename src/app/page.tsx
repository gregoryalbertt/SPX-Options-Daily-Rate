'use client';

import { useEffect, useState, useCallback } from 'react';

type CheckStatus = 'ok' | 'warn' | 'bad';
type Verdict = 'go' | 'caution' | 'skip';

interface Check {
  name: string;
  detail: string;
  status: CheckStatus;
  badge: string;
  value?: number | null;
}

interface CheckResult {
  verdict: Verdict;
  verdictLabel: string;
  verdictSub: string;
  checks: Check[];
  today: string;
  vix: { value: number; change: number } | null;
  es: { gapPct: number; prevClose: number } | null;
}

function getCountdown(): string {
  const now = new Date();
  const market = new Date();
  market.setUTCHours(13, 30, 0, 0);
  if (now > market) market.setDate(market.getDate() + 1);
  const diff = market.getTime() - now.getTime();
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  return `${h}h ${m}m`;
}

const statusColor = (s: CheckStatus) =>
  s === 'ok' ? '#16a34a' : s === 'bad' ? '#dc2626' : '#d97706';
const statusBg = (s: CheckStatus) =>
  s === 'ok' ? '#f0fdf4' : s === 'bad' ? '#fef2f2' : '#fffbeb';
const statusDot = (s: CheckStatus) =>
  s === 'ok' ? '#16a34a' : s === 'bad' ? '#dc2626' : '#d97706';

export default function Home() {
  const [data, setData] = useState<CheckResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastRun, setLastRun] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(getCountdown());
  const [tab, setTab] = useState<'dashboard' | 'setup'>('dashboard');
  const [emailAddr, setEmailAddr] = useState('');
  const [emailStatus, setEmailStatus] = useState('');
  const [schedulerActive, setSchedulerActive] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const runChecks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/check');
      const json: CheckResult = await res.json();
      setData(json);
      setLastRun(new Date().toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }));
    } catch {
      showToast('Failed to fetch data. Check your connection.');
    } finally {
      setLoading(false);
    }
  }, []);

  const sendEmail = useCallback(async (result: CheckResult, addr: string) => {
    if (!addr) return;
    const res = await fetch('/api/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...result, toEmail: addr }),
    });
    const json = await res.json();
    if (json.ok) showToast('Email sent!');
    else showToast('Email error: ' + json.error);
  }, []);

  const handleTestEmail = async () => {
    if (!emailAddr) { setEmailStatus('Enter your email address first.'); return; }
    setEmailStatus('Sending...');
    if (!data) {
      showToast('Run a check first, then send test email.');
      setEmailStatus('');
      return;
    }
    const res = await fetch('/api/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, toEmail: emailAddr }),
    });
    const json = await res.json();
    if (json.ok) setEmailStatus('Sent! Check your inbox.');
    else setEmailStatus('Error: ' + json.error);
  };

  const saveAndActivate = () => {
    if (!emailAddr) { setEmailStatus('Enter your email first.'); return; }
    localStorage.setItem('spx_email', emailAddr);
    setSchedulerActive(true);
    setEmailStatus('Saved! Scheduler active — emails will send at 15:30 Stockholm time.');
    showToast('Scheduler activated.');
  };

  // Load saved email
  useEffect(() => {
    const saved = localStorage.getItem('spx_email');
    if (saved) { setEmailAddr(saved); setSchedulerActive(true); }
  }, []);

  // Countdown ticker
  useEffect(() => {
    const t = setInterval(() => setCountdown(getCountdown()), 30000);
    return () => clearInterval(t);
  }, []);

  // Scheduler — checks at 15:30 Stockholm (13:30 UTC)
  useEffect(() => {
    if (!schedulerActive) return;
    const t = setInterval(() => {
      const now = new Date();
      if (now.getUTCHours() === 13 && now.getUTCMinutes() === 30 && now.getUTCSeconds() < 31) {
        runChecks().then(() => {
          if (data && emailAddr) sendEmail(data, emailAddr);
        });
      }
    }, 20000);
    return () => clearInterval(t);
  }, [schedulerActive, emailAddr, data, runChecks, sendEmail]);

  // Run on mount
  useEffect(() => { runChecks(); }, [runChecks]);

  const verdict = data?.verdict ?? 'go';
  const verdictBg = verdict === 'go' ? '#f0fdf4' : verdict === 'caution' ? '#fffbeb' : '#fef2f2';
  const verdictColor = verdict === 'go' ? '#16a34a' : verdict === 'caution' ? '#d97706' : '#dc2626';
  const verdictEmoji = verdict === 'go' ? '✅' : verdict === 'caution' ? '⚠️' : '🚫';

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 680, margin: '0 auto', padding: '24px 16px', color: '#111' }}>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 600 }}>SPX Trade Filter</div>
          <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>
            {lastRun ? `Last checked: ${lastRun}` : 'Checking...'}
            {schedulerActive && <span style={{ marginLeft: 10, color: '#16a34a' }}>● Scheduler on (15:30 SE)</span>}
          </div>
        </div>
        <button
          onClick={runChecks}
          disabled={loading}
          style={{ fontSize: 13, padding: '6px 14px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}
        >
          {loading ? 'Checking...' : '↻ Check now'}
        </button>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid #e5e7eb', marginBottom: 20 }}>
        {(['dashboard', 'setup'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} style={{
            fontSize: 13, padding: '6px 14px', cursor: 'pointer', background: 'none',
            border: 'none', borderBottom: tab === t ? '2px solid #111' : '2px solid transparent',
            fontWeight: tab === t ? 600 : 400, color: tab === t ? '#111' : '#6b7280',
          }}>
            {t === 'dashboard' ? 'Dashboard' : 'Email setup'}
          </button>
        ))}
      </div>

      {/* Dashboard tab */}
      {tab === 'dashboard' && (
        <>
          {/* Verdict banner */}
          <div style={{ background: verdictBg, borderRadius: 10, padding: '16px 20px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 14 }}>
            <span style={{ fontSize: 30 }}>{loading ? '⏳' : verdictEmoji}</span>
            <div>
              <div style={{ fontSize: 22, fontWeight: 600, color: verdictColor }}>
                {loading ? 'Loading...' : (data?.verdictLabel ?? '—')}
              </div>
              <div style={{ fontSize: 13, color: verdictColor, marginTop: 2 }}>
                {loading ? 'Fetching live data...' : (data?.verdictSub ?? '')}
              </div>
            </div>
          </div>

          {/* Metric cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 12, marginBottom: 20 }}>
            {[
              { label: 'VIX', value: data?.vix ? data.vix.value.toFixed(1) : '—', sub: data?.vix ? `${data.vix.change >= 0 ? '+' : ''}${data.vix.change.toFixed(1)} vs yesterday` : 'Loading', color: data?.vix ? (data.vix.value >= 25 ? '#dc2626' : data.vix.value >= 20 ? '#d97706' : '#16a34a') : '#6b7280' },
              { label: 'ES Gap', value: data?.es ? `${data.es.gapPct >= 0 ? '+' : ''}${data.es.gapPct.toFixed(2)}%` : '—', sub: data?.es ? `Prev: ${data.es.prevClose.toFixed(0)}` : 'Loading', color: data?.es ? (Math.abs(data.es.gapPct) >= 1 ? '#dc2626' : Math.abs(data.es.gapPct) >= 0.5 ? '#d97706' : '#16a34a') : '#6b7280' },
              { label: 'Date', value: data?.today ?? '—', sub: new Date().toLocaleDateString('en-US', { weekday: 'long' }), color: '#111' },
              { label: 'Opens in', value: countdown, sub: 'Stockholm: 15:30', color: '#111' },
            ].map(c => (
              <div key={c.label} style={{ background: '#f9fafb', borderRadius: 8, padding: '12px 14px', border: '1px solid #e5e7eb' }}>
                <div style={{ fontSize: 11, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>{c.label}</div>
                <div style={{ fontSize: 20, fontWeight: 600, color: c.color }}>{c.value}</div>
                <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>{c.sub}</div>
              </div>
            ))}
          </div>

          {/* Checks list */}
          <div style={{ fontSize: 12, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>Parameter checks</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(data?.checks ?? []).map((c, i) => (
              <div key={i} style={{ background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8, padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: statusDot(c.status), display: 'inline-block' }} />
                    {c.name}
                  </div>
                  <div style={{ fontSize: 12, color: '#6b7280', marginTop: 3, paddingLeft: 16 }}>{c.detail}</div>
                </div>
                <span style={{ background: statusBg(c.status), color: statusColor(c.status), padding: '3px 10px', borderRadius: 5, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', marginLeft: 12 }}>
                  {c.badge}
                </span>
              </div>
            ))}
            {/* Manual P/C ratio row */}
            <div style={{ background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8, padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#d97706', display: 'inline-block' }} />
                  Put/Call ratio
                </div>
                <div style={{ fontSize: 12, color: '#6b7280', marginTop: 3, paddingLeft: 16 }}>
                  <a href="https://www.barchart.com/stocks/quotes/%24SPX/put-call-ratios" target="_blank" rel="noreferrer" style={{ color: '#6b7280' }}>
                    Check live on Barchart →
                  </a>
                  {' '}(extreme reading = caution)
                </div>
              </div>
              <span style={{ background: '#fffbeb', color: '#d97706', padding: '3px 10px', borderRadius: 5, fontSize: 12, fontWeight: 600 }}>Manual</span>
            </div>
          </div>
        </>
      )}

      {/* Setup tab */}
      {tab === 'setup' && (
        <div>
          <div style={{ background: '#f9fafb', borderRadius: 10, padding: '16px 20px', marginBottom: 20, fontSize: 13, lineHeight: 1.7, color: '#374151' }}>
            <div style={{ fontWeight: 600, marginBottom: 12, fontSize: 14 }}>Setup — Gmail (free, 5 min)</div>
            <ol style={{ paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <li>Go to your Google account → <strong>Security</strong> → <strong>2-Step Verification</strong> → enable it</li>
              <li>Then go to <strong>App Passwords</strong> (search it in your Google account settings)</li>
              <li>Create an app password — name it "SPX Filter" — copy the 16-character password</li>
              <li>In Vercel, go to your project → <strong>Settings → Environment Variables</strong> and add:<br />
                <code style={{ background: '#e5e7eb', padding: '1px 6px', borderRadius: 4, fontSize: 12 }}>GMAIL_USER</code> = your Gmail address<br />
                <code style={{ background: '#e5e7eb', padding: '1px 6px', borderRadius: 4, fontSize: 12 }}>GMAIL_APP_PASSWORD</code> = the 16-char password
              </li>
              <li>Redeploy on Vercel after adding the variables</li>
              <li>Enter your email below and click <strong>Save & activate</strong></li>
            </ol>
          </div>

          <div style={{ marginBottom: 10 }}>
            <label style={{ fontSize: 13, color: '#374151', display: 'block', marginBottom: 5 }}>Your email address</label>
            <input
              type="email"
              value={emailAddr}
              onChange={e => setEmailAddr(e.target.value)}
              placeholder="you@gmail.com"
              style={{ width: '100%', fontSize: 14, padding: '8px 10px', borderRadius: 6, border: '1px solid #d1d5db', boxSizing: 'border-box' }}
            />
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={saveAndActivate} style={{ fontSize: 13, padding: '8px 16px', background: '#111', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
              💾 Save &amp; activate scheduler
            </button>
            <button onClick={handleTestEmail} style={{ fontSize: 13, padding: '8px 16px', background: '#fff', border: '1px solid #d1d5db', borderRadius: 6, cursor: 'pointer' }}>
              ✉️ Send test email now
            </button>
          </div>
          {emailStatus && <div style={{ marginTop: 10, fontSize: 13, color: '#6b7280' }}>{emailStatus}</div>}
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div style={{ position: 'fixed', bottom: 16, right: 16, background: '#111', color: '#fff', padding: '10px 16px', borderRadius: 8, fontSize: 13, zIndex: 999 }}>
          {toast}
        </div>
      )}
    </main>
  );
}
