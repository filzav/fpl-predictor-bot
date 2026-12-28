# 🏗️ Architecture & Design

This document describes the system architecture, data flow, prediction model, optimization engines, and reliability/security safeguards in **FPL Predictor & Strategist Bot**.

---

## 1. High-Level System Architecture

```mermaid
flowchart TD
    User["Telegram User"] <--> TG["Telegram Bot API"]
    TG <-->|"Long Polling (VM/Local) or Webhook (Cloud Run)"| Entry["src/index.js"]
    Entry --> Bot["src/bot.js (createBot)"]

    subgraph BotLayer["Telegram Interface Layer (src/bot/)"]
        Runtime["runtime.js (Rate Limit, Lock, Safe Reply)"]
        PubCmd["publicCommands.js (/gw, /player, /compare, /captain, /diff)"]
        TeamCmd["teamCommands.js (/setteam, /draft, /myteam, /formation, /transfer, /chips)"]
        Callbacks["callbacks.js (Inline Keyboard cb:*)"]
        Keyboards["keyboards.js (InlineKeyboards & BOT_COMMANDS)"]
    end

    Bot --> BotLayer
    BotLayer --> Service["src/service.js (Orchestrator + Memoized GW Context)"]
    BotLayer --> Formatters["src/formatters/ (HTML Formatters)"]

    subgraph CoreEngines["Domain & Analytics Engines"]
        Predictor["src/predictor.js (xP & 3-GW Horizon Model)"]
        Formation["src/optimizer/formation.js (Starting XI & Bench Order)"]
        Transfers["src/optimizer/transfers.js (1-Move & 2-Move Optimizer)"]
        Chips["src/optimizer/chips.js (WC / FH / BB / TC Advisor)"]
    end

    Service --> Predictor
    Service --> Formation
    Service --> Transfers
    Service --> Chips

    subgraph DataLayer["External Data & Persistence"]
        FplApi["src/fplApi.js (Bounded Cache, In-Flight Dedup, 10s Timeout)"]
        UserStore["src/userStore.js (In-Memory Cache + Atomic JSON Write)"]
    end

    Service --> FplApi
    Service --> UserStore
    BotLayer --> UserStore
    FplApi <--> Upstream["Official FPL API (fantasy.premierleague.com)"]
    UserStore <--> Disk["data/users.json"]
```

---

## 2. Request Lifecycles

### A. Weekly Predictions & Player Comparison (`/gw`, `/player`, `/compare`)

```mermaid
sequenceDiagram
    participant U as Telegram User
    participant R as bot/runtime.js
    participant S as service.js
    participant A as fplApi.js
    participant P as predictor.js
    participant FPL as Official FPL API

    U->>R: /gw MID (or /compare A vs B)
    R->>R: Check 1.5s per-user cooldown
    R->>S: getTopPredictions("MID")
    S->>A: getBootstrapData() + getFixtures()
    alt Cache Hit (within 15 min TTL)
        A-->>S: Cached object references
        S-->>S: Memoized GameweekContext hit (O(1))
    else Cache Cold or Expired
        A->>A: Deduplicate concurrent callers via inFlight Map
        A->>FPL: GET /bootstrap-static/ & /fixtures/ (10s timeout)
        FPL-->>A: JSON payloads
        A-->>S: Fresh data (cached with epoch)
        S->>P: buildAllPredictions() (~750 players + normalized names)
        P-->>S: { predictions, byId }
    end
    S-->>R: Ranked players + gwInfo
    R-->>U: HTML-escaped message + position filter keyboard
```

### B. Mid-Season Team Analysis (`/myteam`, `/formation`, `/transfer`, `/chips`)

The bot resolves the user's squad using a **3-tier source priority** so pre-deadline Wildcards and transfers can be analyzed even though the public FPL API hides pending picks until deadline:

```mermaid
flowchart LR
    Req["Team Command (/formation, /transfer, etc.)"] --> AuthCheck{"FPL_COOKIE set AND Owner ID matches?"}
    AuthCheck -- "Yes" --> LiveTry["GET /api/my-team/{teamId}/ (60s cache)"]
    LiveTry -- "200 OK (15 picks)" --> LiveSrc["Source: LIVE GW(N) (includes Wildcard, exact bank & FT)"]
    LiveTry -- "401/403/Fail" --> DraftCheck
    AuthCheck -- "No" --> DraftCheck{"Valid /draft stored for GW(N)?"}
    DraftCheck -- "Yes" --> DraftSrc["Source: DRAFT GW(N) (auto-expires after deadline)"]
    DraftCheck -- "No" --> PublicSrc["Source: PUBLIC Locked GW(N-1) (fallback step-back on 404)"]

    LiveSrc --> Lazy["Lazy Engine Execution"]
    DraftSrc --> Lazy
    PublicSrc --> Lazy

    Lazy --> OptForm["optimizeFormation() — Always"]
    Lazy --> OptTrans["recommendTransfers() — /myteam, /transfer, /chips"]
    Lazy --> OptChips["recommendChips() — /myteam, /chips only"]
```

---

## 3. Expected Points (`xP`) Prediction Model

Implemented in [src/predictor.js](../src/predictor.js):

1. **Nailedness (`0.05` – `1.00`)**:
   - Mid-season: `0.55 * minutesRatio + 0.45 * startsRatio + recentFormBoost`.
   - Pre-season (`completedGws === 0`): fallback based on ownership percentage.
2. **Base Fixture Expected Points (neutral FDR 3)**:
   - Statistical model: `appearancePts + attackingPts(xG90, xA90) + cleanSheetPts(e^-xGC90) + gkSavePts + bonusPerApp - gcPenalty`.
   - Blended with live FPL signals: `42% statistical + 33% form + 25% PPG`, then `75/25` blended with FPL's own `ep_next`.
3. **Per-Gameweek Adjustment**:
   - Multiplied by **Fixture Difficulty Rating (FDR 1–5)** (separate attack & defense curves), **Home/Away factor** (`1.05` Home / `0.96` Away), **minutes damping**, and **availability probability** (`playProb`).
   - **Blank GW (BGW)**: `0` fixtures → `0 xP`.
   - **Double GW (DGW)**: `2+` fixtures → sum of all fixture `xP` in that GW.
4. **3-GW Horizon (`xP3`)**:
   - Sums predicted `xP` across `targetGw`, `targetGw + 1`, and `targetGw + 2` (capped at GW38), with slight recovery modeling for `doubtful` players in future weeks.

---

## 4. Optimization Engines

| Engine | Module | Core Logic |
|---|---|---|
| **Formation** | [src/optimizer/formation.js](../src/optimizer/formation.js) | Tests all 7 legal FPL formations (`3-4-3` to `5-4-1`), maximizes `Starting XI xP + Captain xP`, sorts bench by descending `xP`, computes diff vs previous GW XI, and falls back safely on incomplete squads. |
| **Transfers** | [src/optimizer/transfers.js](../src/optimizer/transfers.js) | Pre-groups fit non-BGW candidates by position once, scores squad problem severity (injury, BGW, poor `xP3`, heavy FDR, low minutes), compares bench upgrades against the displaced starter (`baselineXP1`/`baselineXP3`), enforces budget + max 3 players per club, respects Wildcard/Free Hit (`hitCost = 0`), and searches both top-single pairs and **downgrade + upgrade** 2-transfer combos. |
| **Chips** | [src/optimizer/chips.js](../src/optimizer/chips.js) | Checks `history.chips` (including WC1 GW1–19 vs WC2 GW20–38), respects `activeChip` (never recommends a second chip on the same GW), and evaluates thresholds for **Triple Captain**, **Bench Boost**, **Free Hit**, and **Wildcard**. |

---

## 5. Security & Reliability Safeguards

- **Cookie Isolation**: `FPL_COOKIE` is gated by `FPL_OWNER_TELEGRAM_ID` and/or `FPL_OWNER_TEAM_ID` via `isLiveCookieAuthorized()` so strangers cannot inspect the owner's private `/my-team/` data.
- **Webhook Verification**: Startup fails fast if `WEBHOOK_URL` is configured without `WEBHOOK_SECRET`.
- **Rate Limiting & Anti-Stampede**:
  - `1.5s` per-user cooldown + per-user in-flight lock for team/callback handlers.
  - `/refresh` restricted to owner (or 60s global cooldown if owner is unset).
  - `inFlight` Promise deduplication in `fplApi.js` prevents thundering-herd upstream fetches.
- **Bounded Memory & Timeouts**: All `fetch()` calls enforce `AbortSignal.timeout(10_000)` and the in-memory cache evicts expired/oldest keys above 200 entries.
- **Atomic Persistence**: `userStore.js` caches in memory and writes via `users.json.<pid>.<ts>.tmp` + atomic `fs.renameSync`. Corrupt JSON is backed up to `users.json.corrupt.<ts>` rather than silently wiped.
- **Container Hardening**: [Dockerfile](../Dockerfile) runs as non-root `USER node`.
