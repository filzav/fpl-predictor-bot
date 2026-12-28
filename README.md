# ⚽ FPL Predictor & Strategist Telegram Bot

A Telegram bot powered by the **Official Fantasy Premier League (FPL) API** that predicts weekly player points (`xP`), compares players head-to-head, optimizes your mid-season formation & Starting XI, recommends transfers (1-move & 2-move combos), and advises when to play your chips (**Wildcard**, **Free Hit**, **Bench Boost**, **Triple Captain**).

100% free — zero paid AI API keys required, zero build step, ~96% test coverage, strict ESLint + TypeScript `checkJs`.

---

## 📚 Documentation

- **[Architecture & Design](docs/ARCHITECTURE.md)** — System diagrams, request lifecycles, `xP` prediction model, optimizer algorithms, and security safeguards.
- **[API Reference](docs/API.md)** — Telegram commands, inline callback payloads, HTTP webhook endpoints, upstream FPL endpoints, and internal JS module APIs.
- **[Setup & Developer Guide](docs/SETUP.md)** — Full local setup, `.env` reference, obtaining `FPL_COOKIE`, Docker usage, and troubleshooting.
- **[GCP Deployment Guide](DEPLOY_GCP.md)** — Deploy 24/7 on **Compute Engine (`e2-micro` Always Free)** or **Cloud Run** (serverless webhook).

---

## 🗺️ Architecture Overview

```mermaid
flowchart LR
    TG["Telegram User"] <--> Bot["src/bot/ (Commands, Callbacks, Rate Limit)"]
    Bot --> Service["src/service.js (Memoized GW Context)"]
    Bot --> Fmt["src/formatters/ (HTML Formatters)"]
    Service --> Pred["src/predictor.js (xP & 3-GW Model)"]
    Service --> Opt["src/optimizer/ (Formation, Transfers, Chips)"]
    Service --> Api["src/fplApi.js (Cache + Dedup + 10s Timeout)"]
    Service --> Store["src/userStore.js (Atomic users.json)"]
    Api <--> FPL["Official FPL API"]
```

*(See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for full sequence diagrams and model formulas.)*

---

## ✨ Key Features

- **Weekly Player Predictions (`/gw`, `/top [GKP|DEF|MID|FWD]`)**: Expected Points (`xP`) combining xG/xA per 90, clean sheet probability, form, PPG, `ep_next`, FDR (1–5), home/away, nailedness, injury status, and automatic **Double GW (DGW)** / **Blank GW (BGW)** detection.
- **Player Deep Dive (`/player <name>`)**: Upcoming GW + 3-GW `xP`, next 5 fixtures, `xGI/90`, ICT, and Buy/Hold/Captain/Sell verdict. Supports accent-insensitive search & club hints (`Odegaard`, `Gross`, `Gabriel ARS`).
- **Head-to-Head Compare (`/compare <A> vs <B>`)**: Side-by-side comparison of `xP`, 3-GW `xP`, form, PPG, `xGI/90`, value (`xP/£m`), ownership, nailedness, avg FDR, and 3-GW schedule.
- **Captains & Differentials (`/captain`, `/diff`)**: Safe captain picks, differential captains (`< 15%`), and low-ownership gems (`< 10%`).
- **Pre-Deadline Squad Analysis (`/draft`, `/cleardraft`, or `FPL_COOKIE`)**: Analyze pending transfers or an active Wildcard *before* the GW deadline passes, with automatic post-deadline draft expiration.
- **Formation Optimizer (`/formation`)**: Evaluates all 7 legal FPL formations (`3-4-3` to `5-4-1`), picks optimal Starting XI + bench order, and diffs against last GW.
- **Transfer Recommender (`/transfer [FT]`)**: Budget-aware & 3-players-per-club compliant 1-transfer and 2-transfer (including downgrade + upgrade) recommendations, with automatic `0` hit cost when Wildcard/Free Hit is active.
- **Chip Advisor (`/chips`, `/powerup`)**: Tracks remaining chips and active chips to advise **Wildcard**, **Free Hit**, **Bench Boost**, **Triple Captain**, or **Hold**.

---

## 📋 Telegram Commands Quick Reference

| Command | Description |
|---|---|
| `/start`, `/help` | Main menu with interactive inline buttons |
| `/gw` or `/top [POS]` | Top 10 predicted players (`GKP`, `DEF`, `MID`, `FWD`, or all) |
| `/player <name>` | Detailed stats & 5-GW schedule (`/player Salah`, `/player Gabriel ARS`) |
| `/compare <A> vs <B>` | Head-to-head comparison (`/compare Haaland vs Wirtz`) |
| `/captain` | Top Captain & Differential Captain picks |
| `/diff` | Differential players (`ownership < 10%`) |
| `/setteam <ID>` | Link your FPL Team ID |
| `/draft <15 players>` | Save pre-deadline Wildcard/transfer draft (optional `bank: 1.5`) |
| `/cleardraft` | Clear draft and revert to FPL API data |
| `/myteam` | Complete squad summary, alerts, captain, transfer & chip overview |
| `/formation` | Optimal formation, Starting XI & bench order |
| `/transfer [FT]` | Buy/sell transfer suggestions (`/transfer 2` for 2 Free Transfers) |
| `/chips` or `/powerup` | Wildcard, Free Hit, Bench Boost & Triple Captain recommendations |
| `/refresh` | Clear FPL cache (owner-only when `FPL_OWNER_TELEGRAM_ID` is set) |

---

## 🚀 Quick Start

**Prerequisites:** Node.js `>= 22`, npm `>= 10`, and a Telegram Bot Token from **[@BotFather](https://t.me/BotFather)**.

```bash
git clone https://github.com/filzav/fpl-predictor-bot.git
cd fpl-predictor-bot
npm install

cp .env.example .env
# Edit .env and set TELEGRAM_BOT_TOKEN=...

npm start
```

### Terminal Preview (No Telegram Token Required)
```bash
npm run preview            # Live GW predictions & captain picks
npm run preview -- 123456  # Full team analysis for FPL Team ID 123456
```

### Quality Checks & Tests
```bash
npm run check          # ESLint + TypeScript checkJs + full test suite
npm run test:coverage  # 35 unit, integration & E2E tests with coverage report
```

---

## 📁 Project Structure

```text
fpl-predictor-bot/
├── src/
│   ├── index.js                  # Entrypoint (env validation, polling / webhook server)
│   ├── bot.js                    # Grammy bot factory (createBot)
│   ├── bot/
│   │   ├── keyboards.js          # Inline keyboards & BOT_COMMANDS
│   │   ├── runtime.js            # Rate limiting, user lock, safe HTML replies
│   │   ├── publicCommands.js     # /start, /gw, /player, /compare, /captain, /diff
│   │   ├── teamCommands.js       # /setteam, /draft, /myteam, /formation, /transfer, /chips, /refresh
│   │   └── callbacks.js          # Inline keyboard callback_query router
│   ├── service.js                # High-level orchestrator & memoized GW context
│   ├── fplApi.js                 # Official FPL API client (cache, dedup, timeouts, cookie guard)
│   ├── predictor.js              # Expected Points (xP / 3-GW xP) & accent-insensitive search
│   ├── optimizer.js              # Barrel re-export for optimizer engines
│   ├── optimizer/
│   │   ├── formation.js          # Optimal FPL formation, Starting XI & bench order
│   │   ├── transfers.js          # 1-move & 2-move (incl. downgrade+upgrade) transfer optimizer
│   │   └── chips.js              # Wildcard, Free Hit, Bench Boost & Triple Captain advisor
│   ├── formatters.js             # Barrel re-export for Telegram HTML formatters
│   ├── formatters/
│   │   ├── shared.js             # HTML escaping, FDR badges, deadline & source notes
│   │   ├── playerFormatters.js   # Weekly, player, captain, differential & compare messages
│   │   └── teamFormatters.js     # MyTeam, formation, transfer & chip messages
│   ├── userStore.js              # In-memory cached + atomic JSON store (data/users.json)
│   ├── types.js                  # Shared JSDoc typedefs for static type checking
│   └── preview.js                # CLI dry-run preview against live FPL API
├── tests/
│   ├── helpers/mockFplData.js    # Realistic FPL fixtures & mock fetch factory
│   ├── fplApi.test.js            # Unit tests — API client, caching, dedup & fallbacks
│   ├── predictor.test.js         # Unit tests — xP model, DGW/BGW, FDR & search
│   ├── optimizer.test.js         # Unit tests — formation, transfers & chips
│   ├── formatters.test.js        # Unit tests — HTML escaping & all formatters
│   ├── userStore.test.js         # Unit tests — atomic writes & corrupt JSON recovery
│   ├── service.integration.test.js # Integration tests — full analytics pipeline
│   └── bot.e2e.test.js           # E2E tests — Telegram updates, callbacks & security guards
├── docs/
│   ├── ARCHITECTURE.md
│   ├── API.md
│   └── SETUP.md
├── DEPLOY_GCP.md                 # Compute Engine Always Free & Cloud Run deployment guide
├── Dockerfile                    # Non-root node:22-alpine production image
├── eslint.config.js              # ESLint flat config
└── jsconfig.json                 # TypeScript strict checkJs config
```
