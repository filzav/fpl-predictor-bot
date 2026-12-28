# 📡 API Reference

This document covers:
1. [Telegram Bot Commands & Callback API](#1-telegram-bot-commands--callback-api)
2. [HTTP Webhook Endpoints](#2-http-webhook-endpoints)
3. [Upstream Official FPL API Endpoints](#3-upstream-official-fpl-api-endpoints)
4. [Internal JavaScript Module API](#4-internal-javascript-module-api)

---

## 1. Telegram Bot Commands & Callback API

### Public Commands (No Team ID Required)

| Command | Arguments | Example | Description |
|---|---|---|---|
| `/start`, `/help` | — | `/start` | Welcome message, linked team status, command list, and main inline menu. |
| `/gw`, `/top` | `[GKP\|DEF\|MID\|FWD]` | `/gw MID` | Top 10 predicted players (`xP`, `3GW xP`, FDR, fixtures, form) for the upcoming GW. Defaults to all positions. |
| `/player` | `<name [CLUB]>` | `/player Odegaard` or `/player Gabriel ARS` | Full player breakdown: GW `xP`, 3-GW `xP`, form, PPG, `xGI/90`, ICT, minutes/nailedness, 5-GW schedule, and verdict. Accent-insensitive. |
| `/compare` | `<A> vs <B>` or `<A>, <B>` | `/compare Haaland vs Wirtz` | Head-to-head comparison across `xP`, `3GW xP`, form, PPG, `xGI/90`, value (`xP/£m`), ownership, nailedness, avg FDR, and 3-GW schedule. Supports club hints (`Silva MCI vs Silva FUL`). |
| `/captain` | — | `/captain` | Top 5 safe captain picks + top 3 differential captains (`ownership < 15%`). |
| `/diff` | — | `/diff` | Top 8 differential assets (`ownership < 10%`, `nailedness >= 0.5`, fit). |

### Manager / Team Commands

| Command | Arguments | Example | Description |
|---|---|---|---|
| `/setteam` | `<TEAM_ID>` | `/setteam 123456` | Verifies and links your FPL Team ID. Switching to a different Team ID automatically clears any old `/draft`. |
| `/draft` | `<15 players>[, bank: X.X]` | `/draft Verbruggen, Dubravka, ..., bank: 1.5` | Saves a pre-deadline 15-player draft (2 GKP, 5 DEF, 5 MID, 3 FWD) for the upcoming GW. Automatically expires once the GW advances. |
| `/cleardraft` | — | `/cleardraft` | Removes the active draft and reverts to official FPL API data. |
| `/myteam` | — | `/myteam` | Complete squad overview: projected optimal `xP`, best formation, captain/VC, injury/BGW alerts, transfer advice, and chip summary. |
| `/formation` | — | `/formation` | Optimal legal formation, Starting XI, bench order, and swaps vs last GW. *(Lazy: skips transfer & chip calculations and `/history/` fetch).* |
| `/transfer` | `[free_transfers]` | `/transfer 2` | Best 1-transfer and 2-transfer (including downgrade + upgrade) recommendations within budget and 3-per-club limit. *(Lazy: skips chip calculation).* |
| `/chips`, `/powerup` | — | `/chips` | Evaluates Wildcard, Free Hit, Bench Boost, and Triple Captain based on remaining chips and active chip status. |
| `/refresh` | — | `/refresh` | Clears all in-memory FPL API caches and forces fresh fetches. Restricted to `FPL_OWNER_TELEGRAM_ID` (or 60s global cooldown if unset). |

### Inline Keyboard Callback Data (`callback_query:data`)

| Callback Payload | Action |
|---|---|
| `cb:top:ALL`, `cb:top:GKP`, `cb:top:DEF`, `cb:top:MID`, `cb:top:FWD` | Replies with top predictions filtered by position. |
| `cb:captain` | Replies with captaincy recommendations. |
| `cb:diff` | Replies with differential picks. |
| `cb:myteam` | Replies with full manager overview (`includeTransfers: true, includeChips: true`). |
| `cb:formation` | Replies with optimal formation (`includeTransfers: false, includeChips: false`). |
| `cb:transfer` | Replies with transfer recommendations (`includeTransfers: true, includeChips: false`). |
| `cb:chips` | Replies with chip recommendations (`includeTransfers: true, includeChips: true`). |

---

## 2. HTTP Webhook Endpoints

Active **only** when `WEBHOOK_URL` is configured (e.g., on GCP Cloud Run):

| Method & Path | Headers | Behavior |
|---|---|---|
| `GET /` | — | Health check endpoint. Returns `200 OK` with `FPL Predictor Bot is running`. |
| `POST /webhook` | `X-Telegram-Bot-Api-Secret-Token: <WEBHOOK_SECRET>` | Receives Telegram Update JSON payloads via `grammy`'s `webhookCallback`. Rejects requests without a matching secret token. |

---

## 3. Upstream Official FPL API Endpoints

Base URL: `https://fantasy.premierleague.com/api`

| Endpoint | Cache TTL | Auth | Purpose & Fallback |
|---|---:|---|---|
| `GET /bootstrap-static/` | 15 min (`FPL_CACHE_TTL_MINUTES`) | Public | All players (`elements`), teams, and Gameweeks (`events`). |
| `GET /fixtures/` | 15 min (`FPL_CACHE_TTL_MINUTES`) | Public | Full season fixture list with home/away FDR and DGW/BGW mapping. |
| `GET /entry/{teamId}/` | 2 min | Public | Manager profile, team name, points, rank, and last deadline bank. |
| `GET /entry/{teamId}/history/` | 2 min | Public | Past GW history and `chips` already played this season. Skipped when `includeChips: false`. |
| `GET /entry/{teamId}/event/{gw}/picks/` | 2 min | Public | Locked 15-man squad for GW `gw`. Automatically steps back up to 3 GWs on `404`. |
| `GET /my-team/{teamId}/` | 1 min | `FPL_COOKIE` (Owner-gated) | Live unconfirmed squad, active Wildcard/Free Hit chip, exact bank & FT. Gracefully falls back to `/draft` or public picks on `401`/`403`/`404`. |

---

## 4. Internal JavaScript Module API

All core types are documented via JSDoc in [src/types.js](../src/types.js) and verified with `npm run typecheck`.

### `src/service.js`
- `getGameweekContext()` → `Promise<{ bootstrap, gwInfo, predictions, byId }>` (memoized per cache epoch)
- `getTopPredictions(positionCode = 'ALL', limit = 10)` → `Promise<{ gwInfo, position, players }>`
- `getCaptainPicks()` → `Promise<{ gwInfo, mainPicks, diffPicks }>`
- `getDifferentialPicks(limit = 8)` → `Promise<{ gwInfo, players }>`
- `searchPlayerAnalysis(query)` → `Promise<{ gwInfo, matches }>`
- `comparePlayers(queryA, queryB)` → `Promise<{ gwInfo, error, a?, b?, samePlayer?, missingA?, missingB?, gwWinner?, horizonWinner?, valueWinner?, overallWinner? }>`
- `parseDraftSquad(rawText)` → `Promise<{ gwInfo, ok, players, bankTenths, counts, notFound, duplicates, isValidComposition }>`
- `analyzeManagerTeam(teamId, options?)` → `Promise<ManagerAnalysis>`
  - `options`: `{ freeTransfers?: number | null, draft?: Draft | null, telegramUserId?: number | string | null, includeTransfers?: boolean, includeChips?: boolean }`

### `src/optimizer.js` (Barrel Re-export)
- `optimizeFormation(squadPlayers)` → `FormationOptimization`
- `recommendTransfers(squadPlayers, allPredictions, { bankTenths, freeTransfers, optimization, activeChip })` → `TransferRecommendation`
- `recommendChips(squadPlayers, optimization, transferAnalysis, history, targetGw, { activeChip })` → `ChipRecommendation`

### `src/predictor.js`
- `buildAllPredictions(bootstrap, fixtures, targetGw)` → `{ predictions, byId }`
- `findPlayersByQuery(predictions, query)` → `PlayerPrediction[]`
- `normalizeName(str)` → `string`
- `formatPrice(costTenths)` → `string`
- `getStatusMeta(player)` → `{ emoji, label, playProb }`
- `buildTeamFixtureMap(fixtures, teamsById)` → `Map<number, Map<number, FixtureItem[]>>`

### `src/bot.js`
- `createBot(token, { ownerTelegramId?, userCooldownMs?, refreshCooldownMs?, botInfo? })` → `Bot`
- `BOT_COMMANDS`, `mainMenuKeyboard()`, `positionFilterKeyboard()`, `teamActionKeyboard()`
