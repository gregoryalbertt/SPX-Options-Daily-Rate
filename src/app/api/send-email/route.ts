import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { verdict, verdictSub, checks, today, toEmail } = body;

  const gmailUser = process.env.GMAIL_USER;
  const gmailPass = process.env.GMAIL_APP_PASSWORD;

  if (!gmailUser || !gmailPass) {
    return NextResponse.json({ error: 'Email not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD in environment variables.' }, { status: 500 });
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: gmailUser, pass: gmailPass },
  });

  const emoji = verdict === 'go' ? '✅' : verdict === 'caution' ? '⚠️' : '🚫';
  const checksHtml = checks
    .map((c: { name: string; badge: string; detail: string; status: string }) => {
      const color = c.status === 'ok' ? '#16a34a' : c.status === 'bad' ? '#dc2626' : '#d97706';
      const bg = c.status === 'ok' ? '#f0fdf4' : c.status === 'bad' ? '#fef2f2' : '#fffbeb';
      return `
        <tr style="border-bottom:1px solid #e5e7eb;">
          <td style="padding:10px 12px;font-size:14px;color:#111;">${c.name}</td>
          <td style="padding:10px 12px;font-size:13px;color:#6b7280;">${c.detail}</td>
          <td style="padding:10px 12px;text-align:center;">
            <span style="background:${bg};color:${color};padding:3px 10px;border-radius:4px;font-size:12px;font-weight:600;">${c.badge}</span>
          </td>
        </tr>`;
    })
    .join('');

  const verdictBg = verdict === 'go' ? '#f0fdf4' : verdict === 'caution' ? '#fffbeb' : '#fef2f2';
  const verdictColor = verdict === 'go' ? '#16a34a' : verdict === 'caution' ? '#d97706' : '#dc2626';

  const html = `
  <div style="font-family:system-ui,sans-serif;max-width:600px;margin:0 auto;padding:24px;">
    <h2 style="font-size:18px;color:#111;margin-bottom:4px;">SPX Trade Filter — ${today}</h2>
    <p style="font-size:13px;color:#6b7280;margin-bottom:20px;">3DTE $140–$350 | Auto-checked at US market open (15:30 Stockholm)</p>

    <div style="background:${verdictBg};border-radius:8px;padding:16px 20px;margin-bottom:24px;display:flex;align-items:center;gap:12px;">
      <span style="font-size:28px;">${emoji}</span>
      <div>
        <div style="font-size:20px;font-weight:600;color:${verdictColor};">${verdict === 'go' ? 'Go' : verdict === 'caution' ? 'Caution' : 'Skip today'}</div>
        <div style="font-size:13px;color:${verdictColor};margin-top:2px;">${verdictSub}</div>
      </div>
    </div>

    <table style="width:100%;border-collapse:collapse;font-family:system-ui,sans-serif;">
      <thead>
        <tr style="background:#f9fafb;">
          <th style="text-align:left;padding:8px 12px;font-size:12px;color:#6b7280;font-weight:500;text-transform:uppercase;letter-spacing:0.05em;">Parameter</th>
          <th style="text-align:left;padding:8px 12px;font-size:12px;color:#6b7280;font-weight:500;text-transform:uppercase;letter-spacing:0.05em;">Detail</th>
          <th style="text-align:center;padding:8px 12px;font-size:12px;color:#6b7280;font-weight:500;text-transform:uppercase;letter-spacing:0.05em;">Signal</th>
        </tr>
      </thead>
      <tbody>${checksHtml}</tbody>
    </table>

    <p style="font-size:12px;color:#9ca3af;margin-top:20px;padding-top:16px;border-top:1px solid #e5e7eb;">
      Also check manually: <a href="https://barchart.com/stocks/quotes/$SPX" style="color:#6b7280;">Put/Call ratio</a> · 
      <a href="https://www.briefing.com/investor/calendars/economic/" style="color:#6b7280;">Economic calendar</a> · 
      <a href="https://finance.yahoo.com/quote/%5EVIX/" style="color:#6b7280;">VIX chart</a>
    </p>
  </div>`;

  try {
    await transporter.sendMail({
      from: `SPX Filter <${gmailUser}>`,
      to: toEmail || gmailUser,
      subject: `${emoji} SPX Filter — ${verdict === 'go' ? 'Go' : verdict === 'caution' ? 'Caution' : 'Skip'} — ${today}`,
      html,
    });
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
