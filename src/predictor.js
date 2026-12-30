import {
  poissonCleanSheetProb,
  poissonGoalsConcededPenalty,
  poissonTailProb,
} from './predictor/poisson.js';
import {
  buildTeamStrengthModel,
  predictMatchGoals,
} from './predictor/teamStrength.js';

export {
  poissonCleanSheetProb,
  poissonGoalsConcededPenalty,
  poissonPmf,
  poissonTailProb,
} from './predictor/poisson.js';
export {
  buildTeamStrengthModel,
  predictMatchGoals,
} from './predictor/teamStrength.js';

/**
 * Positional FPL scoring rules + Empirical Bayes prior rates (per 90 mins).
 * Reflects 2025/26+ FPL scoring (including Defensive Contributions +2 pts).
 */
export const POSITIONS = {
  1: {
    code: 'GKP',
    goalPts: 10,
    csPts: 4,
    priorXG90: 0.0,
    priorXA90: 0.01,
    priorDefCon90: 0,
    defConThreshold: 0,
    priorSaves90: 3.0,
    priorCards90: 0.07,
  },
  2: {
    code: 'DEF',
    goalPts: 6,
    csPts: 4,
    priorXG90: 0.06,
    priorXA90: 0.08,
    priorDefCon90: 6.5,
    defConThreshold: 10,
    priorSaves90: 0,
    priorCards90: 0.21,
  },
  3: {
    code: 'MID',
    goalPts: 5,
    csPts: 1,
    priorXG90: 0.20,
    priorXA90: 0.16,
    priorDefCon90: 6.8,
    defConThreshold: 12,
    priorSaves90: 0,
    priorCards90: 0.19,
  },
  4: {
    code: 'FWD',
    goalPts: 4,
    csPts: 0,
    priorXG90: 0.36,
    priorXA90: 0.11,
    priorDefCon90: 3.8,
    defConThreshold: 12,
    priorSaves90: 0,
    priorCards90: 0.15,
  },
};

const BAYES_PRIOR_MINS = 225; // 2.5 full matches: shrinks tiny cameos without penalizing 1,400+ min stars

/**
 * @param {number} val
 * @param {number} min
 * @param {number} max
 */
function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Empirical Bayes shrinkage of an observed per-90 rate toward a positional prior.
 * Prevents tiny-sample cameos (e.g., 100 mins with 1 lucky goal) from dominating xP.
 * @param {number} observedRate
 * @param {number} minutes
 * @param {number} priorRate
 * @param {number} [priorMins]
 * @returns {number}
 */
export function shrinkPer90(observedRate, minutes, priorRate, priorMins = BAYES_PRIOR_MINS) {
  const m = Math.max(0, minutes || 0);
  if (m <= 0) return priorRate;
  return (m * observedRate + priorMins * priorRate) / (m + priorMins);
}

/**
 * @param {number} costTenths
 * @returns {string}
 */
export function formatPrice(costTenths) {
  return `£${(costTenths / 10).toFixed(1)}m`;
}

/**
 * @param {unknown} str
 * @returns {string}
 */
export function normalizeName(str) {
  return String(str ?? '')
    .replace(/ø/gi, 'o')
    .replace(/ß/g, 'ss')
    .replace(/đ/gi, 'd')
    .replace(/ł/gi, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * @param {{ status?: string, chance_of_playing_next_round?: number | null }} player
 * @returns {{ emoji: string, label: string, playProb: number }}
 */
export function getStatusMeta(player) {
  const status = player.status;
  const chance = player.chance_of_playing_next_round;

  if (status === 'a' && (chance === null || chance === undefined || chance === 100)) {
    return { emoji: '🟢', label: 'Fit', playProb: 1.0 };
  }
  if (status === 'd' || (chance !== null && chance !== undefined && chance > 0 && chance < 100)) {
    const p = chance !== null && chance !== undefined ? chance / 100 : 0.5;
    return { emoji: '🟡', label: `Ragu (${Math.round(p * 100)}%)`, playProb: p };
  }
  if (status === 'i') return { emoji: '🔴', label: 'Cedera', playProb: 0 };
  if (status === 's') return { emoji: '🔴', label: 'Skorsing', playProb: 0 };
  if (status === 'u' || status === 'n') return { emoji: '🔴', label: 'Tidak Tersedia', playProb: 0 };

  return { emoji: '🟡', label: 'Cek Status', playProb: 0.5 };
}

/**
 * Build a map of teamId -> gw -> array of fixture objects (enriched with teamLambda & oppLambda when strengthModel supplied).
 * @param {any[]} fixtures
 * @param {Map<number, any>} teamsById
 * @param {import('./predictor/teamStrength.js').TeamStrengthModel | null} [strengthModel]
 * @returns {Map<number, Map<number, import('./types.js').FixtureItem[]>>}
 */
export function buildTeamFixtureMap(fixtures, teamsById, strengthModel = null) {
  /** @type {Map<number, Map<number, import('./types.js').FixtureItem[]>>} */
  const map = new Map();
  for (const teamId of teamsById.keys()) {
    map.set(teamId, new Map());
  }

  for (const fx of fixtures) {
    if (!fx.event) continue;

    const homeTeam = teamsById.get(fx.team_h);
    const awayTeam = teamsById.get(fx.team_a);
    if (!homeTeam || !awayTeam) continue;

    const matchGoals = strengthModel
      ? predictMatchGoals(
          strengthModel,
          fx.team_h,
          fx.team_a,
          fx.team_h_difficulty,
          fx.team_a_difficulty
        )
      : { homeLambda: 1.52, awayLambda: 1.24 };

    /**
     * @param {number} teamId
     * @param {import('./types.js').FixtureItem} entry
     */
    const addFixture = (teamId, entry) => {
      const gwMap = map.get(teamId);
      if (!gwMap) return;
      if (!gwMap.has(fx.event)) gwMap.set(fx.event, []);
      gwMap.get(fx.event)?.push(entry);
    };

    addFixture(fx.team_h, {
      gw: fx.event,
      isHome: true,
      opponentId: fx.team_a,
      opponentShort: awayTeam.short_name,
      fdr: fx.team_h_difficulty,
      label: `${awayTeam.short_name}(H)`,
      kickoffTime: fx.kickoff_time,
      teamLambda: Number(matchGoals.homeLambda.toFixed(2)),
      oppLambda: Number(matchGoals.awayLambda.toFixed(2)),
    });

    addFixture(fx.team_a, {
      gw: fx.event,
      isHome: false,
      opponentId: fx.team_h,
      opponentShort: homeTeam.short_name,
      fdr: fx.team_a_difficulty,
      label: `${homeTeam.short_name}(A)`,
      kickoffTime: fx.kickoff_time,
      teamLambda: Number(matchGoals.awayLambda.toFixed(2)),
      oppLambda: Number(matchGoals.homeLambda.toFixed(2)),
    });
  }

  return map;
}

/**
 * Estimate expected minutes distribution (pPlay, p60, pSub, xMins, nailedness)
 * given availability probability, season minutes/starts, completed GWs, and recent form.
 * @param {any} player
 * @param {number} completedGws
 * @param {number} playProb
 * @returns {{ nailedness: number, pStart: number, p60: number, pSub: number, xMins: number }}
 */
function estimateMinutesModel(player, completedGws, playProb) {
  if (playProb <= 0) {
    return { nailedness: 0, pStart: 0, p60: 0, pSub: 0, xMins: 0 };
  }

  const mins = player.minutes || 0;
  const starts = player.starts || 0;
  const form = parseFloat(player.form) || 0;
  const ownership = parseFloat(player.selected_by_percent) || 0;

  if (completedGws <= 0) {
    const nailedness = clamp(0.55 + ownership / 60, 0.2, 0.96);
    const pStart = nailedness * playProb;
    const p60 = pStart * 0.9;
    const pSub = clamp((1 - pStart) * 0.25 * playProb, 0, 1 - p60);
    const xMins = Math.round(p60 * 82 + pSub * 22);
    return { nailedness, pStart, p60, pSub, xMins };
  }

  const maxPossibleMinutes = completedGws * 90;
  const minRatio = clamp(mins / Math.max(90, maxPossibleMinutes), 0, 1);
  const startRatio = clamp(starts / Math.max(1, completedGws), 0, 1);

  // Recent form activity boosts players returning from injury or recently nailed in XI
  const recentBoost = form >= 4.0 ? 0.22 : form >= 2.0 ? 0.14 : form > 0 ? 0.06 : 0;
  const nailedness = clamp(minRatio * 0.5 + startRatio * 0.5 + recentBoost, 0.04, 0.99);

  // Average minutes per start (differentiates 90-min players vs 62-min early-subbed wingers)
  const avgMinsPerStart = starts > 0 ? clamp(mins / starts, 45, 90) : 72;
  const condP60GivenStart = clamp((avgMinsPerStart - 40) / 36, 0.35, 0.97);

  const pStart = clamp(nailedness * playProb, 0, 1);
  const p60 = clamp(pStart * condP60GivenStart, 0, 1);
  // Cameo probability (either subbed on from bench OR started and subbed off before 60')
  const benchCameoProb =
    player.element_type === 1 ? 0.01 : clamp((1 - pStart) * (mins > 0 ? 0.28 : 0.05) * playProb, 0, 0.35);
  const shortStartProb = Math.max(0, pStart - p60);
  const pSub = clamp(shortStartProb + benchCameoProb, 0, Math.max(0, 1 - p60));

  const xMins = Math.round(clamp(p60 * Math.max(68, avgMinsPerStart) + pSub * 22, 0, 90));

  return { nailedness, pStart, p60, pSub, xMins };
}

/**
 * Predict expected points and full component breakdown for a single GW.
 * Combines Poisson match goals/CS/conceded/DefCon + Bayesian-shrunk player rates + form/ep_next ensemble.
 * @param {any} player
 * @param {typeof POSITIONS[1]} posInfo
 * @param {number} completedGws
 * @param {number} playProb
 * @param {import('./types.js').FixtureItem[]} gwFixtures
 * @param {import('./predictor/teamStrength.js').TeamRating | undefined} teamRating
 * @param {number} leagueAvgGoals
 * @returns {{ xP: number, breakdown: import('./types.js').ExpectedPointsBreakdown }}
 */
function predictForGw(player, posInfo, completedGws, playProb, gwFixtures, teamRating, leagueAvgGoals) {
  const emptyBreakdown = {
    xMins: 0,
    p60: 0,
    csProb: 0,
    minPts: 0,
    attackPts: 0,
    csPts: 0,
    defConPts: 0,
    bonusPts: 0,
    cardPts: 0,
  };

  if (!gwFixtures || gwFixtures.length === 0 || playProb <= 0) {
    return { xP: 0, breakdown: emptyBreakdown };
  }

  const mins = player.minutes || 0;
  const minsModel = estimateMinutesModel(player, completedGws, playProb);
  const minFraction = minsModel.xMins / 90;

  // Bayesian-shrunk underlying per-90 rates blended with finishing/assist skill (72% xG/xA + 28% actual G/A)
  const rawXG90 = parseFloat(player.expected_goals_per_90) || 0;
  const rawXA90 = parseFloat(player.expected_assists_per_90) || 0;
  const rawGoals90 = mins >= 90 ? ((player.goals_scored || 0) / mins) * 90 : rawXG90;
  const rawAssists90 = mins >= 90 ? ((player.assists || 0) / mins) * 90 : rawXA90;
  const blendedXG90 = rawXG90 * 0.72 + rawGoals90 * 0.28;
  const blendedXA90 = rawXA90 * 0.72 + rawAssists90 * 0.28;

  const rawDefCon90 = parseFloat(player.defensive_contribution_per_90) || 0;
  const rawSaves90 = parseFloat(player.saves_per_90) || 0;

  let shrunkXG90 = shrinkPer90(blendedXG90, mins, posInfo.priorXG90);
  let shrunkXA90 = shrinkPer90(blendedXA90, mins, posInfo.priorXA90);

  // Set-piece & penalty taker structural floor (stabilizes small-sample variance)
  const isPenTaker = player.penalties_order === 1;
  const isCornerTaker = player.corners_and_indirect_freekicks_order === 1;
  if (isPenTaker && mins < 900) shrunkXG90 += 0.04;
  if (isCornerTaker && mins < 900) shrunkXA90 += 0.03;

  const shrunkDefCon90 =
    posInfo.defConThreshold > 0
      ? shrinkPer90(rawDefCon90, mins, posInfo.priorDefCon90, 270)
      : 0;
  const shrunkSaves90 =
    player.element_type === 1
      ? shrinkPer90(rawSaves90, mins, posInfo.priorSaves90, 270)
      : 0;

  // Card penalty per 90 (yellow = -1, red = -3) with Bayesian shrinkage
  const totalCardPtsSeason = Number(player.yellow_cards || 0) + Number(player.red_cards || 0) * 3;
  const obsCards90 = mins >= 90 ? (totalCardPtsSeason / mins) * 90 : posInfo.priorCards90;
  const shrunkCards90 = shrinkPer90(obsCards90, mins, posInfo.priorCards90, 360);

  // Historical bonus per 90 (allows elite bonus magnets like Haaland ~1.4/90 without artificial ceiling)
  const obsBonus90 = mins >= 90 ? ((player.bonus || 0) / mins) * 90 : 0.25;
  const shrunkBonus90 = clamp(shrinkPer90(obsBonus90, mins, 0.20, 180), 0, 1.75);

  // Recent form & FPL's own ep_next for short-term tactical-role responsiveness
  const form = parseFloat(player.form) || 0;
  const ppg = parseFloat(player.points_per_game) || 0;
  const epNext = parseFloat(player.ep_next) || 0;

  const teamBaselineGoals = Math.max(0.85, leagueAvgGoals * (teamRating?.overallAttack ?? 1.0));

  let totalXP = 0;
  let sumMinPts = 0;
  let sumAttackPts = 0;
  let sumCsPts = 0;
  let sumDefConPts = 0;
  let sumBonusPts = 0;
  let sumCardPts = 0;
  let csProbSum = 0;

  for (const fx of gwFixtures) {
    const teamLambda = fx.teamLambda ?? leagueAvgGoals;
    const oppLambda = fx.oppLambda ?? leagueAvgGoals;

    // 1) Appearance points: 2 * P(>=60') + 1 * P(1..59')
    const minPts = 2 * minsModel.p60 + minsModel.pSub;

    // 2) Attacking points with sub-linear match elasticity (prevents overreacting to 1 leaky defence)
    const rawAttackRatio = teamLambda / teamBaselineGoals;
    const attackMatchMult = clamp(Math.pow(Math.max(0.25, rawAttackRatio), 0.65), 0.76, 1.28);
    const expGoals = shrunkXG90 * attackMatchMult * minFraction;
    const expAssists = shrunkXA90 * attackMatchMult * minFraction;
    const attackPts = expGoals * posInfo.goalPts + expAssists * 3;

    // 3) Clean sheet points & exact Poisson goals-conceded penalty (gated by P(>=60'))
    const csProb = poissonCleanSheetProb(oppLambda);
    csProbSum += csProb;
    const rawCsPts = posInfo.csPts * csProb * minsModel.p60;
    const gcPenalty =
      player.element_type <= 2 ? poissonGoalsConcededPenalty(oppLambda) * minsModel.p60 : 0;
    const savePts =
      player.element_type === 1
        ? ((shrunkSaves90 * clamp(oppLambda / leagueAvgGoals, 0.72, 1.35) * minFraction) / 3) * 0.95
        : 0;
    const netDefPts = rawCsPts - gcPenalty + savePts;

    // 4) 2025/26+ FPL Defensive Contributions (+2 pts for DEF >= 10, MID/FWD >= 12)
    let defConPts = 0;
    if (posInfo.defConThreshold > 0 && shrunkDefCon90 > 0) {
      // Players defend more when facing stronger attacking opponents
      const defPressureMult = clamp(oppLambda / leagueAvgGoals, 0.80, 1.28);
      const lambdaDC = shrunkDefCon90 * defPressureMult * minFraction;
      defConPts = 2 * poissonTailProb(lambdaDC, posInfo.defConThreshold) * minsModel.p60;
    }

    // 5) Bonus points (historical BPS rate + match attack/CS synergy)
    const synergyMult =
      player.element_type <= 2
        ? clamp(0.75 + csProb * 0.7, 0.75, 1.35)
        : clamp(0.75 + (attackMatchMult - 0.75) * 0.6, 0.75, 1.35);
    const bonusPts = shrunkBonus90 * synergyMult * minFraction;

    // 6) Yellow/Red card expected penalty
    const cardPts = shrunkCards90 * minFraction;

    const componentXP = Math.max(0, minPts + attackPts + netDefPts + defConPts + bonusPts - cardPts);

    // 7) Ensemble calibration with recent form & ep_next (handles sudden role/position shifts)
    const fixtureScale =
      player.element_type <= 2
        ? clamp(0.65 + csProb * 0.95, 0.70, 1.32)
        : clamp(attackMatchMult, 0.72, 1.32);

    let fixtureXP = componentXP;
    if (mins >= 90) {
      const formAnchor = (form * 0.55 + ppg * 0.45) * fixtureScale * playProb;
      if (epNext > 0) {
        const epAnchor = epNext * clamp(fixtureScale, 0.88, 1.15) * playProb;
        fixtureXP = componentXP * 0.52 + formAnchor * 0.24 + epAnchor * 0.24;
      } else {
        fixtureXP = componentXP * 0.65 + formAnchor * 0.35;
      }
    } else if (epNext > 0) {
      fixtureXP = componentXP * 0.50 + epNext * fixtureScale * playProb * 0.50;
    }

    totalXP += Math.max(0, fixtureXP);
    sumMinPts += minPts;
    sumAttackPts += attackPts;
    sumCsPts += netDefPts;
    sumDefConPts += defConPts;
    sumBonusPts += bonusPts;
    sumCardPts += cardPts;
  }

  return {
    xP: totalXP,
    breakdown: {
      xMins: minsModel.xMins,
      p60: Number(minsModel.p60.toFixed(2)),
      csProb: Number((csProbSum / gwFixtures.length).toFixed(2)),
      minPts: Number(sumMinPts.toFixed(2)),
      attackPts: Number(sumAttackPts.toFixed(2)),
      csPts: Number(sumCsPts.toFixed(2)),
      defConPts: Number(sumDefConPts.toFixed(2)),
      bonusPts: Number(sumBonusPts.toFixed(2)),
      cardPts: Number(sumCardPts.toFixed(2)),
    },
  };
}

/**
 * Build full predictions for every player in the game for targetGw + next 3 GWs.
 * @param {any} bootstrap
 * @param {any[]} fixtures
 * @param {number} targetGw
 */
export function buildAllPredictions(bootstrap, fixtures, targetGw) {
  const teamsById = new Map(bootstrap.teams.map((t) => [t.id, t]));
  const strengthModel = buildTeamStrengthModel(
    bootstrap.teams,
    bootstrap.elements,
    fixtures,
    targetGw
  );
  const fixtureMap = buildTeamFixtureMap(fixtures, teamsById, strengthModel);
  const completedGws = bootstrap.events.filter((e) => e.finished).length;
  const leagueAvgGoals = (strengthModel.leagueHomeGoals + strengthModel.leagueAwayGoals) / 2;

  // Track exact finished matches per team so an in-progress GW doesn't skew nailedness
  /** @type {Map<number, number>} */
  const teamFinishedGames = new Map();
  for (const fx of fixtures || []) {
    if (!fx.finished) continue;
    teamFinishedGames.set(fx.team_h, (teamFinishedGames.get(fx.team_h) || 0) + 1);
    teamFinishedGames.set(fx.team_a, (teamFinishedGames.get(fx.team_a) || 0) + 1);
  }

  const predictions = bootstrap.elements.map((player) => {
    const team = teamsById.get(player.team);
    const posKey = /** @type {1|2|3|4} */ (
      player.element_type >= 1 && player.element_type <= 4 ? player.element_type : 3
    );
    const posInfo = POSITIONS[posKey];
    const statusMeta = getStatusMeta(player);
    const teamRating = strengthModel.ratings.get(player.team);
    const effectiveTeamGws = Math.max(completedGws, teamFinishedGames.get(player.team) || 0);
    const minsModel = estimateMinutesModel(player, effectiveTeamGws, statusMeta.playProb);

    const teamGwMap = fixtureMap.get(player.team) || new Map();
    const gwFixtures = teamGwMap.get(targetGw) || [];

    const gw1Pred = predictForGw(
      player,
      posInfo,
      effectiveTeamGws,
      statusMeta.playProb,
      gwFixtures,
      teamRating,
      leagueAvgGoals
    );
    const xP = Number(gw1Pred.xP.toFixed(2));

    const next3Fixtures = [];
    let xP3 = 0;
    for (let offset = 0; offset < 3; offset++) {
      const gw = targetGw + offset;
      if (gw > 38) break;
      const fxList = teamGwMap.get(gw) || [];
      next3Fixtures.push({ gw, fixtures: fxList });
      const futurePlayProb =
        offset === 0
          ? statusMeta.playProb
          : player.status === 'd'
            ? Math.min(1, statusMeta.playProb + 0.25)
            : statusMeta.playProb;
      xP3 += predictForGw(
        player,
        posInfo,
        effectiveTeamGws,
        futurePlayProb,
        fxList,
        teamRating,
        leagueAvgGoals
      ).xP;
    }

    const next5Schedule = [];
    for (let offset = 0; offset < 5; offset++) {
      const gw = targetGw + offset;
      if (gw > 38) break;
      const fxList = teamGwMap.get(gw) || [];
      next5Schedule.push({
        gw,
        labels: fxList.length ? fxList.map((f) => f.label) : ['BLANK'],
        avgFdr: fxList.length
          ? Number((fxList.reduce((acc, f) => acc + f.fdr, 0) / fxList.length).toFixed(1))
          : 0,
        count: fxList.length,
      });
    }

    const avgFdrNext3 = (() => {
      const allFx = next3Fixtures.flatMap((g) => g.fixtures);
      if (!allFx.length) return 5;
      return Number((allFx.reduce((s, f) => s + f.fdr, 0) / allFx.length).toFixed(1));
    })();

    const webName = player.web_name;
    const fullName = `${player.first_name} ${player.second_name}`;
    const teamShort = team?.short_name || '???';

    return {
      id: player.id,
      webName,
      fullName,
      normalizedWebName: normalizeName(webName),
      normalizedFullName: normalizeName(fullName),
      normalizedTeamShort: normalizeName(teamShort),
      teamId: player.team,
      teamShort,
      teamName: team?.name || 'Unknown',
      positionId: player.element_type,
      position: posInfo.code,
      priceTenths: player.now_cost,
      price: formatPrice(player.now_cost),
      ownership: parseFloat(player.selected_by_percent) || 0,
      form: parseFloat(player.form) || 0,
      ppg: parseFloat(player.points_per_game) || 0,
      totalPoints: player.total_points || 0,
      minutes: player.minutes || 0,
      xGI90: parseFloat(player.expected_goal_involvements_per_90) || 0,
      xG90: parseFloat(player.expected_goals_per_90) || 0,
      xA90: parseFloat(player.expected_assists_per_90) || 0,
      defCon90: parseFloat(player.defensive_contribution_per_90) || 0,
      ictIndex: parseFloat(player.ict_index) || 0,
      isPenTaker: player.penalties_order === 1,
      news: player.news || '',
      status: player.status,
      statusEmoji: statusMeta.emoji,
      statusLabel: statusMeta.label,
      playProb: statusMeta.playProb,
      nailedness: Number(minsModel.nailedness.toFixed(2)),
      xMins: gw1Pred.breakdown.xMins,
      breakdown: gw1Pred.breakdown,
      gwFixtures,
      fixturesLabel: gwFixtures.length ? gwFixtures.map((f) => f.label).join(', ') : 'BLANK',
      fixturesCount: gwFixtures.length,
      isDGW: gwFixtures.length >= 2,
      isBGW: gwFixtures.length === 0,
      avgFdr: gwFixtures.length
        ? Number((gwFixtures.reduce((s, f) => s + f.fdr, 0) / gwFixtures.length).toFixed(1))
        : 0,
      avgFdrNext3,
      xP,
      xP3: Number(xP3.toFixed(2)),
      valueScore: player.now_cost > 0 ? Number((xP / (player.now_cost / 10)).toFixed(2)) : 0,
      next5Schedule,
    };
  });

  const byId = new Map(predictions.map((p) => [p.id, p]));
  return { predictions, byId };
}

/**
 * Find players by name, supporting accent-insensitive lookup and optional club hint:
 * e.g., "Gabriel (ARS)" or "Gabriel ARS" or "Odegaard".
 * @param {any[]} predictions
 * @param {string} query
 */
export function findPlayersByQuery(predictions, query) {
  const raw = String(query ?? '').trim();
  if (!raw) return [];

  const getWeb = (p) => p.normalizedWebName ?? normalizeName(p.webName);
  const getFull = (p) => p.normalizedFullName ?? normalizeName(p.fullName);
  const getTeam = (p) => p.normalizedTeamShort ?? normalizeName(p.teamShort);

  let nameQuery = raw;
  /** @type {string | null} */
  let clubFilter = null;

  const parenMatch = raw.match(/^(.+?)\s*\(([A-Za-z]{3})\)\s*$/);
  if (parenMatch) {
    nameQuery = parenMatch[1].trim();
    clubFilter = normalizeName(parenMatch[2]);
  } else {
    const spaceMatch = raw.match(/^(.+?)\s+([A-Za-z]{3})$/);
    if (spaceMatch) {
      const candidateClub = normalizeName(spaceMatch[2]);
      const isRealClub = predictions.some((p) => getTeam(p) === candidateClub);
      if (isRealClub) {
        nameQuery = spaceMatch[1].trim();
        clubFilter = candidateClub;
      }
    }
  }

  const q = normalizeName(nameQuery);
  if (!q) return [];

  const pool = clubFilter
    ? predictions.filter((p) => getTeam(p) === clubFilter)
    : predictions;

  const exact = pool.filter((p) => getWeb(p) === q || getFull(p) === q);
  if (exact.length) {
    return exact.sort((a, b) => b.xP - a.xP || b.ownership - a.ownership);
  }

  return pool
    .filter(
      (p) =>
        getWeb(p).includes(q) ||
        getFull(p).includes(q) ||
        (!clubFilter && getTeam(p) === q)
    )
    .sort((a, b) => b.xP - a.xP || b.ownership - a.ownership);
}
