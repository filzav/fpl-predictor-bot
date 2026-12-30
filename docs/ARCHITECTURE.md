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

## 3. Expected Points (`xP`) Prediction Model (v2)

Implemented in [src/predictor.js](../src/predictor.js), [src/predictor/poisson.js](../src/predictor/poisson.js), and [src/predictor/teamStrength.js](../src/predictor/teamStrength.js):

1. **Venue-Specific Team Strength Model (`teamStrength.js`)**:
   - Learns Home/Away Attack & Defence ratings from **time-decayed finished fixtures** ($w = e^{-0.05 \cdot \text{age}}$) blended `60/40` with team-level underlying `expected_goals` / `expected_goals_conceded`, shrunk with Empirical Bayes (5-game prior) toward league averages.
   - Predicts exact match expected goals ($\lambda_{\text{for}}, \lambda_{\text{against}}$) per fixture (dynamically ramping confidence from `45%` early season up to `85%` by GW12+ while keeping FPL FDR as a prior).
2. **Expected Minutes (`xMins`) Distribution**:
   - Estimates $P_{\text{start}}$, $P_{60}$ (using average minutes per start `minutes / starts`), $P_{\text{sub}}$ (cameo probability), and `xMins` using exact finished games per team (avoiding skew during live in-progress GWs).
   - Appearance points: $\text{xMinPts} = 2 \cdot P_{60} + 1 \cdot P_{\text{sub}}$.
3. **Bayesian-Shrunk Per-90 Rates & Finishing Skill**:
   - Blends `72% xG90 + 28% goals/90` (and `72% xA90 + 28% assists/90`) and applies **Empirical Bayes shrinkage** ($M_0 = 225$ mins) toward positional priors so 90-minute cameos don't hijack rankings while 1,400+ min stars retain true skill.
   - Applies **sub-linear match elasticity** (`pow(teamLambda / teamBaseline, 0.65)`, clamped `[0.76, 1.28]`) and stabilizes small-sample penalty/corner takers (`penalties_order === 1`).
4. **Exact Poisson Clean Sheet, Goals Conceded & Defensive Contributions (`poisson.js`)**:
   - **Clean Sheet**: $P(\text{CS}) = e^{-\lambda_{\text{against}}}$, gated by $P_{60}$.
   - **Goals Conceded Penalty (GKP/DEF)**: Exact $\sum_{k=2}^{12} \lfloor k/2 \rfloor \cdot P(\text{Poisson}(\lambda_{\text{against}}) = k) \cdot P_{60}$.
   - **2025/26+ Defensive Contributions (+2 pts)**: Exact upper-tail Poisson $P(\text{Poisson}(\lambda_{\text{dc}}) \ge T)$ (`T = 10` for DEF, `T = 12` for MID/FWD) scaled by opponent attacking pressure.
   - **Cards & Bonus**: Subtracts Bayesian-shrunk yellow (`-1`) & red (`-3`) card penalties and estimates bonus with attack/CS synergy.
5. **Ensemble Calibration & 3-GW Horizon (`xP3`)**:
   - Blends the Poisson component model (`52%`) with recent FPL `form`/`PPG` (`24%`) and `ep_next` (`24%`) scaled to the matchup, summed over `targetGw .. targetGw + 2` (capped at GW38).
   - Exposes full `breakdown` (`xMins`, `csProb`, `minPts`, `attackPts`, `csPts`, `defConPts`, `bonusPts`, `cardPts`) in `/player`.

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
