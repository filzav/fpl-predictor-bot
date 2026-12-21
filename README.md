# ⚽ FPL Predictor & Strategist Telegram Bot

A Telegram bot powered by the **Official FPL API** to predict player points every Gameweek (`xP`), analyze your squad mid-season, recommend transfers (buy/sell), optimize your formation & Starting XI, and advise when to play your chips (`Wildcard`, `Free Hit`, `Bench Boost`, `Triple Captain`).

100% free — no paid AI API key required!

## ✨ Features

- **Weekly Player Predictions (`/gw`, `/top [GKP|DEF|MID|FWD]`)**: Expected Points (`xP`) model combining form, xG/xA per 90, clean sheet probability, Fixture Difficulty Rating (FDR), home/away advantage, nailedness (minutes), injury status, and automatic **Double GW (DGW)** / **Blank GW (BGW)** detection.
- **Player Deep Dive (`/player <name>`)**: Upcoming GW and 3-GW `xP` projections, next 5 fixtures, xGI/90, ICT index, and a clear verdict (Buy / Hold / Captain / Sell).
- **Head-to-Head Compare (`/compare <A> vs <B>`)**: Side-by-side comparison of `xP`, 3-GW `xP`, form/PPG, xGI/90, value (`xP/£m`), ownership, nailedness, average FDR, next 3 fixtures, and an overall pick.
- **Captains & Differentials (`/captain`, `/diff`)**: Top safe captaincy picks, differential captain options, and low-ownership (< 10%) players.
- **Personal Squad Analysis (`/setteam <ID>`, `/myteam`)**: Tracks injury/BGW alerts, projected points, and tactical summary for your linked FPL team.
- **Pre-Deadline Squad Support (`/draft <15 players>`, `/cleardraft`, or optional `FPL_COOKIE`)**: Analyze your pending transfers or active Wildcard *before* the GW deadline! Supports accent-insensitive search (`Odegaard`, `Gross`, `Muharemovic`, etc.).
- **Formation Optimizer (`/formation`)**: Evaluates all legal FPL formations (`3-4-3` to `5-4-1`), picks the optimal Starting XI and bench order, and shows recommended changes compared to last GW.
- **Transfer Recommendations (`/transfer [FT]`)**: Flags weak/injured/blanking assets and suggests the best replacements within your budget and the 3-players-per-club limit, including 1-transfer vs 2-transfer (hit `-4`) evaluations.
- **Chip / Power-Up Strategy (`/chips` or `/powerup`)**: Checks which chips are still available on your account and recommends whether to play **Wildcard**, **Free Hit**, **Bench Boost**, **Triple Captain**, or **Hold**.

## 🚀 Setup & Running Locally

### 1. Create a Telegram Bot (1 Minute)
1. Open Telegram and search for **@BotFather**.
2. Send `/newbot`, choose a name and a username ending in `bot` (e.g., `my_fpl_predictor_bot`).
3. Copy the **HTTP API Token** provided by @BotFather.

### 2. Configure `.env`
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
*(On Windows PowerShell: `Copy-Item .env.example .env`)*

Open `.env` and add your bot token:
```env
TELEGRAM_BOT_TOKEN=123456789:ABCDefGhIJKlmNoPQRsTUVwxyZ
```

*(Optional)* To read your live pre-deadline squad directly from `/api/my-team/{id}/` without using `/draft`, you can set `FPL_COOKIE` in `.env` using your browser's FPL session cookie.

### 3. Install & Start
```bash
npm install
npm start
```

### 4. Terminal Preview (Optional, No Telegram Token Needed)
Test live predictions directly from the Official FPL API in your terminal:
```bash
npm run preview
```
Or preview the full analysis for a specific FPL Team ID:
```bash
npm run preview -- 123456
```

### 5. Run Unit Tests
```bash
npm test
```

## 🔍 How to Find Your FPL Team ID
1. Log in at [fantasy.premierleague.com](https://fantasy.premierleague.com).
2. Click the **Points** tab.
3. Look at the URL: `https://fantasy.premierleague.com/entry/123456/event/15` — **`123456`** is your Team ID.
4. Send `/setteam 123456` to your Telegram bot.

## ☁️ Deploying to GCP
See [DEPLOY_GCP.md](DEPLOY_GCP.md) for step-by-step instructions to deploy on **Compute Engine (`e2-micro` Always Free)** with PM2 or **Cloud Run** (Docker + Webhook mode).
