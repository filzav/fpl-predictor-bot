# 🛠️ Setup & Developer Guide

Complete step-by-step instructions to configure, run, test, and troubleshoot **FPL Predictor & Strategist Bot** locally or in Docker.

For Google Cloud Platform deployment (**Compute Engine Always Free** or **Cloud Run**), see [DEPLOY_GCP.md](../DEPLOY_GCP.md).

---

## 1. Prerequisites

- **Node.js `>= 22.0.0`** (uses built-in `fetch`, `AbortSignal.timeout`, and `node:test`)
- **npm `>= 10`**
- A Telegram account to create a bot token via **@BotFather**

Verify your environment:
```bash
node --version   # v22.x or newer
npm --version
```

---

## 2. Clone & Install

```bash
git clone https://github.com/filzav/fpl-predictor-bot.git
cd fpl-predictor-bot
npm install
```

---

## 3. Create a Telegram Bot Token

1. Open Telegram and message **[@BotFather](https://t.me/BotFather)**.
2. Send `/newbot`.
3. Enter a display name (e.g., `FPL Predictor Bot`) and a username ending with `bot` (e.g., `my_fpl_predictor_bot`).
4. Copy the **HTTP API Token**.

---

## 4. Configure Environment Variables (`.env`)

Copy `.env.example` to `.env`:
```bash
# Linux / macOS / Git Bash
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

### Environment Variables Reference

| Variable | Required | Default | Description |
|---|:---:|---|---|
| `TELEGRAM_BOT_TOKEN` | **Yes** | — | Bot token from `@BotFather`. |
| `FPL_CACHE_TTL_MINUTES` | No | `15` | Cache TTL (in minutes) for `/bootstrap-static/` and `/fixtures/`. |
| `FPL_FETCH_TIMEOUT_MS` | No | `10000` | Upstream HTTP timeout in milliseconds. |
| `FPL_COOKIE` | No | — | Browser session cookie for live pre-deadline `/api/my-team/{id}/` reads. |
| `FPL_OWNER_TELEGRAM_ID` | Recommended if `FPL_COOKIE` set | — | Restricts `FPL_COOKIE` usage and `/refresh` strictly to your Telegram User ID (get yours via `@userinfobot`). |
| `FPL_OWNER_TEAM_ID` | Optional | — | Further restricts `FPL_COOKIE` to a single FPL Team ID. |
| `WEBHOOK_URL` | Cloud Run only | — | Public HTTPS base URL. Enables Webhook mode instead of polling. |
| `WEBHOOK_SECRET` | **Yes** if `WEBHOOK_URL` set | — | Secret token verifying incoming Telegram webhook requests. Startup fails if missing when `WEBHOOK_URL` is set. |
| `PORT` | No | `8080` | HTTP port in Webhook mode. |
| `SKIP_SET_COMMANDS` | No | `false` | Set `true` to skip calling `setMyCommands` on startup (auto-skipped on Cloud Run when `K_SERVICE` is set). |

---

## 5. Optional: Getting Your IDs & `FPL_COOKIE`

### Find Your FPL Team ID
1. Log in at [fantasy.premierleague.com](https://fantasy.premierleague.com).
2. Click the **Points** tab.
3. Read the number in the browser URL: `https://fantasy.premierleague.com/entry/123456/event/18` → **`123456`**.

### Find Your Telegram User ID (`FPL_OWNER_TELEGRAM_ID`)
- Message **[@userinfobot](https://t.me/userinfobot)** on Telegram and copy the numeric **Id**.

### Get `FPL_COOKIE` (Optional, for Live Pre-Deadline Sync)
1. Log in to [fantasy.premierleague.com](https://fantasy.premierleague.com) and open the **Pick Team** tab.
2. Open browser DevTools (`F12`) → **Network** tab → filter by `my-team`.
3. Refresh the page (`F5`), click the `my-team` request → **Headers** → **Request Headers** → copy the entire `Cookie:` value.
4. Put it in `.env` alongside `FPL_OWNER_TELEGRAM_ID` and `FPL_OWNER_TEAM_ID`.

> **Security Note:** Never commit `.env` or share `FPL_COOKIE`. Cookies expire periodically — when expired, the bot automatically falls back to `/draft` or public locked picks.

---

## 6. Running & Development Scripts

| Script | Command | Purpose |
|---|---|---|
| Start bot (production) | `npm start` | Runs `src/index.js` in polling mode (or webhook mode if `WEBHOOK_URL` is set). |
| Watch mode (dev) | `npm run dev` | Runs `node --watch src/index.js` with auto-reload on file changes. |
| Live CLI preview | `npm run preview` | Fetches live FPL data and prints GW predictions in your terminal (no Telegram token needed). |
| Live team preview | `npm run preview -- 123456` | Runs full formation, transfer, and chip analysis for Team ID `123456` in your terminal. |
| Lint | `npm run lint` | Runs ESLint across `src/` and `tests/`. |
| Static type check | `npm run typecheck` | Runs `tsc -p jsconfig.json --noEmit` (`checkJs: true`, `strict: true`). |
| Unit / Integration / E2E tests | `npm test` | Runs all 35 tests using Node's native test runner (zero external network calls). |
| Coverage report | `npm run test:coverage` | Runs all tests with line/branch/function coverage table. |
| Full quality gate | `npm run check` | Runs `lint` + `typecheck` + `test` sequentially. |

---

## 7. Running Locally with Docker

```bash
docker build -t fpl-predictor-bot .
docker run --rm --env-file .env -v "$(pwd)/data:/app/data" fpl-predictor-bot
```

*(The container runs as non-root `USER node` and mounts `./data` so `users.json` persists across container restarts.)*

---

## 8. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Bot shows previous GW squad after Wildcard/transfers | Official FPL public API hides upcoming GW picks until the deadline passes. | Use `/draft <15 players>` in Telegram, or configure `FPL_COOKIE` + `FPL_OWNER_TELEGRAM_ID` in `.env`. |
| `❌ WEBHOOK_SECRET wajib diatur...` on startup | `WEBHOOK_URL` is set without `WEBHOOK_SECRET`. | Add a random string `WEBHOOK_SECRET=...` to `.env` (or unset `WEBHOOK_URL` for polling mode). |
| `⏳ Server FPL sedang sibuk/maintenance` | FPL API returned `503` or `429` (common right around GW deadlines). | Wait a few minutes and retry. |
| `/draft` reports wrong position count for common surname (e.g., `Silva`, `Gabriel`) | Multiple players share the same last name. | Add the 3-letter club code, e.g., `Silva MCI` or `Gabriel (ARS)`. |
| `Permission denied (publickey)` on GCP VM `git pull` | VM SSH key not generated or not added to GitHub Deploy Keys. | Generate `~/.ssh/id_ed25519` on VM and add `.pub` under GitHub Repo → **Settings → Deploy keys**. |
