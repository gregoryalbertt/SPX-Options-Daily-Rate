# SPX Trade Filter

Daily pre-market filter for your 3DTE $140-$350 SPX options bot.
Checks VIX, ES futures gap, economic calendar, FOMC blackout, and OpEx week.
Sends an email at 15:30 Stockholm time (US market open) with GO / CAUTION / SKIP.

---

## Deploy in 4 steps (takes ~10 minutes)

### Step 1 — Install Node.js
Go to https://nodejs.org → download the **LTS** version → install it.
Open Terminal (Mac) or Command Prompt (Windows) and run:
```
node -v
```
You should see a version number like `v20.x.x`. ✅

---

### Step 2 — Install and run the app locally (to test)
```bash
# Go into the project folder (replace the path with wherever you unzipped it)
cd spx-filter

# Install dependencies
npm install

# Start the app
npm run dev
```
Open http://localhost:3000 in your browser. You should see the dashboard. ✅

---

### Step 3 — Deploy to Vercel (free hosting, always-on)

1. Go to https://github.com → sign up or log in → create a **new repository** named `spx-filter`
2. Upload all these project files to that repository (drag and drop in the GitHub UI)
3. Go to https://vercel.com → sign up with your GitHub account
4. Click **Add New Project** → select your `spx-filter` repo → click **Deploy**
5. Wait ~2 minutes. Vercel gives you a URL like `https://spx-filter-xyz.vercel.app` ✅

---

### Step 4 — Set up Gmail email sending

1. Go to https://myaccount.google.com/security
2. Enable **2-Step Verification** (required for app passwords)
3. Search for **App Passwords** in your Google account → create one → name it "SPX Filter"
4. Copy the 16-character password

5. In Vercel: go to your project → **Settings** → **Environment Variables** → add:
   - `GMAIL_USER` = your Gmail address (e.g. you@gmail.com)
   - `GMAIL_APP_PASSWORD` = the 16-character app password (no spaces)

6. Go to **Deployments** → click the three dots → **Redeploy** (so it picks up the env vars)

7. Open your Vercel app URL → go to **Email setup** tab → enter your email → click **Save & activate**

8. Click **Send test email now** to confirm it works ✅

---

## How it works

- Every day at **15:30 Stockholm time** (when US market opens), the app:
  1. Fetches live VIX and ES futures from Yahoo Finance (server-side, no CORS issues)
  2. Checks the economic calendar for high-impact events
  3. Detects FOMC blackout days and OpEx week
  4. Sends you an email with the full breakdown and a GO / CAUTION / SKIP verdict

- **Note:** The scheduler runs while the browser tab is open on the Vercel URL.
  For fully automated (no tab needed), you can upgrade to a Vercel Cron Job — ask Claude for help with that.

---

## Updating the economic calendar

Open `src/app/api/check/route.ts` and find the `SCHEDULED_EVENTS` object.
Add dates and events as needed:
```ts
'2026-08-07': ['Non-Farm Payrolls'],
'2026-09-10': ['CPI release'],
```
Then commit and push to GitHub — Vercel redeploys automatically.
