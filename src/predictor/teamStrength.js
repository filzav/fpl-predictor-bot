/**
 * Venue-specific (Home/Away) Team Attack & Defence Strength Model.
 * Uses time-decayed finished fixture goals blended with team-level underlying xG/xGC
 * and Empirical Bayes shrinkage toward league averages (Dixon-Coles inspired).
 */

const DEFAULT_HOME_GOALS = 1.52;
const DEFAULT_AWAY_GOALS = 1.24;
const PRIOR_GAMES = 5.0;
const TIME_DECAY_RATE = 0.05;

const FDR_ATTACK_FALLBACK = { 1: 1.25, 2: 1.12, 3: 1.0, 4: 0.88, 5: 0.76 };
const FDR_DEF_FALLBACK = { 1: 0.75, 2: 0.88, 3: 1.0, 4: 1.14, 5: 1.30 };

/**
 * @typedef {Object} TeamRating
 * @property {number} homeAttack   Relative to league home average (1.0 = average)
 * @property {number} awayAttack   Relative to league away average (1.0 = average)
 * @property {number} homeDefence  Goals conceded relative to league away average (lower = better defence)
 * @property {number} awayDefence  Goals conceded relative to league home average (lower = better defence)
 * @property {number} overallAttack
 * @property {number} overallDefence
 * @property {number} sampleGames
 */

/**
 * @typedef {Object} TeamStrengthModel
 * @property {number} leagueHomeGoals
 * @property {number} leagueAwayGoals
 * @property {Map<number, TeamRating>} ratings
 * @property {number} finishedCount
 */

/**
 * Clamp a number to [min, max].
 * @param {number} val
 * @param {number} min
 * @param {number} max
 */
function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Build team strength ratings from finished fixtures (strictly before targetGw)
 * and player-level underlying expected goals/conceded.
 * @param {any[]} teams
 * @param {any[]} elements
 * @param {any[]} fixtures
 * @param {number} targetGw
 * @returns {TeamStrengthModel}
 */
export function buildTeamStrengthModel(teams, elements, fixtures, targetGw) {
  const finished = (fixtures || []).filter(
    (fx) =>
      fx.finished &&
      typeof fx.team_h_score === 'number' &&
      typeof fx.team_a_score === 'number' &&
      (!fx.event || fx.event < targetGw)
  );

  const latestGw = finished.reduce((max, fx) => Math.max(max, fx.event || 1), 1);

  // League-wide weighted home/away goal averages
  let totalWeight = 0;
  let weightedHomeGoals = 0;
  let weightedAwayGoals = 0;

  /** @type {Map<number, { hW: number, hGF: number, hGA: number, aW: number, aGF: number, aGA: number, games: number }>} */
  const teamStats = new Map();
  for (const t of teams) {
    teamStats.set(t.id, { hW: 0, hGF: 0, hGA: 0, aW: 0, aGF: 0, aGA: 0, games: 0 });
  }

  for (const fx of finished) {
    const age = Math.max(0, latestGw - (fx.event || latestGw));
    const w = Math.exp(-TIME_DECAY_RATE * age);

    totalWeight += w;
    weightedHomeGoals += w * fx.team_h_score;
    weightedAwayGoals += w * fx.team_a_score;

    const h = teamStats.get(fx.team_h);
    const a = teamStats.get(fx.team_a);
    if (h) {
      h.hW += w;
      h.hGF += w * fx.team_h_score;
      h.hGA += w * fx.team_a_score;
      h.games += 1;
    }
    if (a) {
      a.aW += w;
      a.aGF += w * fx.team_a_score;
      a.aGA += w * fx.team_h_score;
      a.games += 1;
    }
  }

  const leagueHomeGoals =
    totalWeight >= 15
      ? clamp(weightedHomeGoals / totalWeight, 1.15, 1.95)
      : DEFAULT_HOME_GOALS;
  const leagueAwayGoals =
    totalWeight >= 15
      ? clamp(weightedAwayGoals / totalWeight, 0.95, 1.65)
      : DEFAULT_AWAY_GOALS;
  const leagueAvgPerTeam = (leagueHomeGoals + leagueAwayGoals) / 2;

  // Aggregate underlying team xG (sum of player xG) and team xGC (max-minutes starter xGC90)
  /** @type {Map<number, { totalXG: number, bestMin: number, repXGC90: number }>} */
  const underlying = new Map();
  for (const t of teams) {
    underlying.set(t.id, { totalXG: 0, bestMin: 0, repXGC90: leagueAvgPerTeam });
  }
  for (const el of elements || []) {
    const u = underlying.get(el.team);
    if (!u) continue;
    const xg = parseFloat(el.expected_goals) || 0;
    u.totalXG += xg;
    const mins = el.minutes || 0;
    const xgc90 = parseFloat(el.expected_goals_conceded_per_90);
    if (mins > u.bestMin && Number.isFinite(xgc90) && mins >= 180) {
      u.bestMin = mins;
      u.repXGC90 = xgc90;
    }
  }

  /** @type {Map<number, TeamRating>} */
  const ratings = new Map();

  for (const t of teams) {
    const st = teamStats.get(t.id) || { hW: 0, hGF: 0, hGA: 0, aW: 0, aGF: 0, aGA: 0, games: 0 };
    const u = underlying.get(t.id) || { totalXG: 0, bestMin: 0, repXGC90: leagueAvgPerTeam };

    // Empirical Bayes shrunk goal rates from finished fixtures
    const hGF = (st.hGF + PRIOR_GAMES * leagueHomeGoals) / (st.hW + PRIOR_GAMES);
    const hGA = (st.hGA + PRIOR_GAMES * leagueAwayGoals) / (st.hW + PRIOR_GAMES);
    const aGF = (st.aGF + PRIOR_GAMES * leagueAwayGoals) / (st.aW + PRIOR_GAMES);
    const aGA = (st.aGA + PRIOR_GAMES * leagueHomeGoals) / (st.aW + PRIOR_GAMES);

    // Underlying xG/xGC anchor (reduces finishing variance)
    const teamXGPerGame =
      st.games >= 3 && u.totalXG > 0
        ? (u.totalXG + PRIOR_GAMES * leagueAvgPerTeam) / (st.games + PRIOR_GAMES)
        : leagueAvgPerTeam;
    const xgAttackRel = clamp(teamXGPerGame / leagueAvgPerTeam, 0.55, 1.75);
    const xgcDefRel = clamp(u.repXGC90 / leagueAvgPerTeam, 0.55, 1.75);

    // Blend venue actual goals (60%) with underlying team xG/xGC (40%)
    const homeAttack = clamp((hGF / leagueHomeGoals) * 0.6 + xgAttackRel * 0.4, 0.55, 1.80);
    const awayAttack = clamp((aGF / leagueAwayGoals) * 0.6 + xgAttackRel * 0.4, 0.55, 1.80);
    const homeDefence = clamp((hGA / leagueAwayGoals) * 0.6 + xgcDefRel * 0.4, 0.55, 1.80);
    const awayDefence = clamp((aGA / leagueHomeGoals) * 0.6 + xgcDefRel * 0.4, 0.55, 1.80);

    ratings.set(t.id, {
      homeAttack,
      awayAttack,
      homeDefence,
      awayDefence,
      overallAttack: (homeAttack + awayAttack) / 2,
      overallDefence: (homeDefence + awayDefence) / 2,
      sampleGames: st.games,
    });
  }

  return {
    leagueHomeGoals,
    leagueAwayGoals,
    ratings,
    finishedCount: finished.length,
  };
}

/**
 * Predict expected goals for a specific fixture (homeLambda, awayLambda).
 * Blends data-driven venue ratings with FPL's FDR (heavier FDR weight early in season).
 * @param {TeamStrengthModel} model
 * @param {number} homeTeamId
 * @param {number} awayTeamId
 * @param {number} [homeFdr]
 * @param {number} [awayFdr]
 * @returns {{ homeLambda: number, awayLambda: number }}
 */
export function predictMatchGoals(model, homeTeamId, awayTeamId, homeFdr = 3, awayFdr = 3) {
  const hRating = model.ratings.get(homeTeamId);
  const aRating = model.ratings.get(awayTeamId);

  const clampedHFdr = /** @type {1|2|3|4|5} */ (clamp(Math.round(homeFdr || 3), 1, 5));
  const clampedAFdr = /** @type {1|2|3|4|5} */ (clamp(Math.round(awayFdr || 3), 1, 5));

  const fdrHomeLambda = model.leagueHomeGoals * FDR_ATTACK_FALLBACK[clampedHFdr];
  const fdrAwayLambda = model.leagueAwayGoals * FDR_ATTACK_FALLBACK[clampedAFdr];

  if (!hRating || !aRating || model.finishedCount < 10) {
    // Early season / mock without finished scores: rely on FDR + slight venue advantage
    const defAdjH = FDR_DEF_FALLBACK[clampedAFdr];
    const defAdjA = FDR_DEF_FALLBACK[clampedHFdr];
    return {
      homeLambda: clamp((fdrHomeLambda + model.leagueHomeGoals * defAdjH) / 2, 0.4, 3.2),
      awayLambda: clamp((fdrAwayLambda + model.leagueAwayGoals * defAdjA) / 2, 0.35, 3.0),
    };
  }

  const statHomeLambda = model.leagueHomeGoals * hRating.homeAttack * aRating.awayDefence;
  const statAwayLambda = model.leagueAwayGoals * aRating.awayAttack * hRating.homeDefence;

  // Dynamic confidence weight: ramps from 0.55 at 3 games to 0.85 by GW12+
  const avgGames = (hRating.sampleGames + aRating.sampleGames) / 2;
  const dataWeight = clamp(0.45 + (avgGames / 12) * 0.4, 0.45, 0.85);
  const fdrWeight = 1 - dataWeight;

  return {
    homeLambda: clamp(statHomeLambda * dataWeight + fdrHomeLambda * fdrWeight, 0.35, 3.4),
    awayLambda: clamp(statAwayLambda * dataWeight + fdrAwayLambda * fdrWeight, 0.30, 3.2),
  };
}
