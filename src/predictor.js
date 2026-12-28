export const POSITIONS = {
  1: { code: 'GKP', goalPts: 6, csPts: 4 },
  2: { code: 'DEF', goalPts: 6, csPts: 4 },
  3: { code: 'MID', goalPts: 5, csPts: 1 },
  4: { code: 'FWD', goalPts: 4, csPts: 0 },
};

const FDR_ATTACK_MULT = {
  1: 1.24,
  2: 1.13,
  3: 1.0,
  4: 0.87,
  5: 0.75,
};

const FDR_DEF_MULT = {
  1: 1.32,
  2: 1.16,
  3: 1.0,
  4: 0.82,
  5: 0.68,
};

export function formatPrice(costTenths) {
  return `£${(costTenths / 10).toFixed(1)}m`;
}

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
 * Build a map of teamId -> gw -> array of fixture objects
 */
export function buildTeamFixtureMap(fixtures, teamsById) {
  const map = new Map();
  for (const teamId of teamsById.keys()) {
    map.set(teamId, new Map());
  }

  for (const fx of fixtures) {
    if (!fx.event) continue;

    const homeTeam = teamsById.get(fx.team_h);
    const awayTeam = teamsById.get(fx.team_a);
    if (!homeTeam || !awayTeam) continue;

    const addFixture = (teamId, entry) => {
      const gwMap = map.get(teamId);
      if (!gwMap.has(fx.event)) gwMap.set(fx.event, []);
      gwMap.get(fx.event).push(entry);
    };

    addFixture(fx.team_h, {
      gw: fx.event,
      isHome: true,
      opponentId: fx.team_a,
      opponentShort: awayTeam.short_name,
      fdr: fx.team_h_difficulty,
      label: `${awayTeam.short_name}(H)`,
      kickoffTime: fx.kickoff_time,
    });

    addFixture(fx.team_a, {
      gw: fx.event,
      isHome: false,
      opponentId: fx.team_h,
      opponentShort: homeTeam.short_name,
      fdr: fx.team_a_difficulty,
      label: `${homeTeam.short_name}(A)`,
      kickoffTime: fx.kickoff_time,
    });
  }

  return map;
}

/**
 * Estimate how nailed a player is (0.0 .. 1.0) based on recent minutes & starts.
 */
function computeNailedness(player, completedGws) {
  if (completedGws <= 0) {
    const ownership = parseFloat(player.selected_by_percent) || 0;
    return Math.min(1, 0.55 + ownership / 60);
  }

  const maxPossibleMinutes = completedGws * 90;
  const minRatio = Math.min(1, (player.minutes || 0) / Math.max(90, maxPossibleMinutes));
  const startRatio = Math.min(1, (player.starts || 0) / Math.max(1, completedGws));

  const form = parseFloat(player.form) || 0;
  const recentBoost = form >= 4.0 ? 0.25 : form >= 2.0 ? 0.15 : 0;

  return Math.max(0.05, Math.min(1, minRatio * 0.55 + startRatio * 0.45 + recentBoost));
}

/**
 * Estimate base expected points for 1 average (FDR 3, neutral) fixture if playing.
 */
function computeBaseFixturePoints(player, posInfo, nailedness) {
  const form = parseFloat(player.form) || 0;
  const ppg = parseFloat(player.points_per_game) || 0;
  const xG90 = parseFloat(player.expected_goals_per_90) || 0;
  const xA90 = parseFloat(player.expected_assists_per_90) || 0;
  const parsedXGC90 = parseFloat(player.expected_goals_conceded_per_90);
  const xGC90 =
    Number.isFinite(parsedXGC90) && (player.minutes || 0) >= 90 ? parsedXGC90 : 1.35;
  const saves90 = parseFloat(player.saves_per_90) || 0;
  const epNext = parseFloat(player.ep_next) || 0;

  const appPts = nailedness >= 0.65 ? 1.95 : nailedness >= 0.35 ? 1.45 : 0.8;
  const attackPts = (xG90 * posInfo.goalPts + xA90 * 3) * Math.min(1, nailedness + 0.15);

  const csProb = Math.exp(-Math.max(0.5, Math.min(2.6, xGC90)));
  const csPts = posInfo.csPts * csProb * (nailedness >= 0.5 ? 1 : 0.6);

  const savePts = player.element_type === 1 ? (saves90 / 3) * 0.9 : 0;
  const gcPenalty =
    player.element_type <= 2 ? Math.max(0, (xGC90 - 0.8) * 0.45) : 0;

  const apps = Math.max(1, Math.round((player.minutes || 0) / 70));
  const bonusPerApp = Math.min(1.2, (player.bonus || 0) / apps);

  const statModelPts = Math.max(0, appPts + attackPts + csPts + savePts + bonusPerApp - gcPenalty);

  const hasRealMinutes = (player.minutes || 0) >= 90;
  if (!hasRealMinutes) {
    return epNext > 0 ? epNext * 0.75 + statModelPts * 0.25 : statModelPts;
  }

  let blended = statModelPts * 0.42 + form * 0.33 + ppg * 0.25;
  if (epNext > 0) {
    blended = blended * 0.75 + epNext * 0.25;
  }

  return Math.max(0, blended);
}

/**
 * Predict points for a specific GW given a player's base score & fixtures in that GW.
 */
function predictForGw(player, basePts, nailedness, playProb, gwFixtures) {
  if (!gwFixtures || gwFixtures.length === 0 || playProb <= 0) {
    return 0;
  }

  let total = 0;
  for (const fx of gwFixtures) {
    const fdr = Math.max(1, Math.min(5, fx.fdr || 3));
    const isDefensive = player.element_type <= 2;
    const fdrMult = isDefensive ? FDR_DEF_MULT[fdr] : FDR_ATTACK_MULT[fdr];
    const homeMult = fx.isHome ? 1.05 : 0.96;

    const minutesFactor = nailedness >= 0.7 ? 1.0 : 0.55 + nailedness * 0.65;
    total += basePts * fdrMult * homeMult * minutesFactor;
  }

  return total * playProb;
}

/**
 * Build full predictions for every player in the game for targetGw + next 3 GWs.
 */
export function buildAllPredictions(bootstrap, fixtures, targetGw) {
  const teamsById = new Map(bootstrap.teams.map((t) => [t.id, t]));
  const fixtureMap = buildTeamFixtureMap(fixtures, teamsById);
  const completedGws = bootstrap.events.filter((e) => e.finished).length;

  const predictions = bootstrap.elements.map((player) => {
    const team = teamsById.get(player.team);
    const posInfo = POSITIONS[player.element_type] || POSITIONS[3];
    const statusMeta = getStatusMeta(player);
    const nailedness = computeNailedness(player, completedGws);
    const basePts = computeBaseFixturePoints(player, posInfo, nailedness);

    const teamGwMap = fixtureMap.get(player.team) || new Map();
    const gwFixtures = teamGwMap.get(targetGw) || [];

    const xP = Number(
      predictForGw(player, basePts, nailedness, statusMeta.playProb, gwFixtures).toFixed(2)
    );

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
      xP3 += predictForGw(player, basePts, nailedness, futurePlayProb, fxList);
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
      ictIndex: parseFloat(player.ict_index) || 0,
      news: player.news || '',
      status: player.status,
      statusEmoji: statusMeta.emoji,
      statusLabel: statusMeta.label,
      playProb: statusMeta.playProb,
      nailedness: Number(nailedness.toFixed(2)),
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
 */
export function findPlayersByQuery(predictions, query) {
  const raw = String(query ?? '').trim();
  if (!raw) return [];

  const getWeb = (p) => p.normalizedWebName ?? normalizeName(p.webName);
  const getFull = (p) => p.normalizedFullName ?? normalizeName(p.fullName);
  const getTeam = (p) => p.normalizedTeamShort ?? normalizeName(p.teamShort);

  // Detect optional club filter: "Name (ARS)" or "Name ARS"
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
