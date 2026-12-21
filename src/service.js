import {
  getBootstrapData,
  getFixtures,
  getLatestManagerSquad,
  resolveGameweeks,
} from './fplApi.js';
import { buildAllPredictions, findPlayersByQuery } from './predictor.js';
import {
  optimizeFormation,
  recommendChips,
  recommendTransfers,
} from './optimizer.js';

export async function getGameweekContext() {
  const [bootstrap, fixtures] = await Promise.all([
    getBootstrapData(),
    getFixtures(),
  ]);
  const gwInfo = resolveGameweeks(bootstrap.events);
  const { predictions, byId, teamsById } = buildAllPredictions(
    bootstrap,
    fixtures,
    gwInfo.targetGw
  );

  return {
    bootstrap,
    fixtures,
    gwInfo,
    predictions,
    byId,
    teamsById,
  };
}

export async function getTopPredictions(positionCode = 'ALL', limit = 10) {
  const ctx = await getGameweekContext();
  const pos = positionCode.toUpperCase();
  const filtered =
    pos === 'ALL'
      ? ctx.predictions
      : ctx.predictions.filter((p) => p.position === pos);

  const top = [...filtered]
    .filter((p) => p.playProb > 0 && !p.isBGW)
    .sort((a, b) => b.xP - a.xP || b.xP3 - a.xP3)
    .slice(0, limit);

  return { gwInfo: ctx.gwInfo, position: pos, players: top };
}

export async function getCaptainPicks() {
  const ctx = await getGameweekContext();
  const fitPlayers = ctx.predictions.filter((p) => p.playProb >= 0.75 && !p.isBGW);

  const mainPicks = [...fitPlayers]
    .sort((a, b) => b.xP - a.xP || b.form - a.form)
    .slice(0, 5);

  const diffPicks = [...fitPlayers]
    .filter((p) => p.ownership < 15)
    .sort((a, b) => b.xP - a.xP || b.xGI90 - a.xGI90)
    .slice(0, 3);

  return { gwInfo: ctx.gwInfo, mainPicks, diffPicks };
}

export async function getDifferentialPicks(limit = 8) {
  const ctx = await getGameweekContext();
  const players = ctx.predictions
    .filter((p) => p.playProb >= 0.75 && !p.isBGW && p.ownership < 10 && p.nailedness >= 0.5)
    .sort((a, b) => b.xP - a.xP || b.xP3 - a.xP3)
    .slice(0, limit);

  return { gwInfo: ctx.gwInfo, players };
}

export async function searchPlayerAnalysis(query) {
  const ctx = await getGameweekContext();
  const matches = findPlayersByQuery(ctx.predictions, query);
  return {
    gwInfo: ctx.gwInfo,
    matches: matches.slice(0, 5),
  };
}

export async function comparePlayers(queryA, queryB) {
  const ctx = await getGameweekContext();
  const matchesA = findPlayersByQuery(ctx.predictions, queryA);
  const matchesB = findPlayersByQuery(ctx.predictions, queryB);

  if (!matchesA.length || !matchesB.length) {
    return {
      gwInfo: ctx.gwInfo,
      error: true,
      missingA: !matchesA.length ? queryA : null,
      missingB: !matchesB.length ? queryB : null,
    };
  }

  const a = matchesA[0];
  const b = matchesB[0];

  const gwWinner = a.xP === b.xP ? null : a.xP > b.xP ? a : b;
  const horizonWinner = a.xP3 === b.xP3 ? null : a.xP3 > b.xP3 ? a : b;
  const valueWinner =
    a.valueScore === b.valueScore ? null : a.valueScore > b.valueScore ? a : b;

  // Weighted composite score: 50% 3-GW xP, 35% GW1 xP, 15% value
  const scoreA = a.xP3 * 0.5 + a.xP * 0.35 + a.valueScore * 1.5;
  const scoreB = b.xP3 * 0.5 + b.xP * 0.35 + b.valueScore * 1.5;
  const overallWinner =
    Math.abs(scoreA - scoreB) < 0.35 ? null : scoreA > scoreB ? a : b;

  return {
    gwInfo: ctx.gwInfo,
    error: false,
    a,
    b,
    gwWinner,
    horizonWinner,
    valueWinner,
    overallWinner,
  };
}

export async function parseDraftSquad(rawText) {
  const ctx = await getGameweekContext();
  const tokens = rawText
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const players = [];
  const seenIds = new Set();
  const notFound = [];
  const duplicates = [];

  for (const token of tokens) {
    const matches = findPlayersByQuery(ctx.predictions, token);
    if (!matches.length) {
      notFound.push(token);
      continue;
    }
    const chosen = matches.find((m) => !seenIds.has(m.id)) || matches[0];
    if (seenIds.has(chosen.id)) {
      duplicates.push(chosen.webName);
      continue;
    }
    seenIds.add(chosen.id);
    players.push(chosen);
  }

  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const p of players) counts[p.positionId] = (counts[p.positionId] || 0) + 1;

  const isValidComposition =
    players.length === 15 &&
    counts[1] === 2 &&
    counts[2] === 5 &&
    counts[3] === 5 &&
    counts[4] === 3;

  return {
    gwInfo: ctx.gwInfo,
    ok: notFound.length === 0 && duplicates.length === 0 && isValidComposition,
    players,
    counts,
    notFound,
    duplicates,
    isValidComposition,
  };
}

export async function analyzeManagerTeam(
  teamId,
  { freeTransfers = null, draft = null } = {}
) {
  const ctx = await getGameweekContext();
  const managerData = await getLatestManagerSquad(teamId, ctx.bootstrap.events);
  const { entry, history, picksData, liveTransfers, picksGw, source, targetGw } =
    managerData;

  const useDraft =
    source !== 'live' &&
    draft &&
    draft.targetGw === targetGw &&
    Array.isArray(draft.playerIds) &&
    draft.playerIds.length === 15;

  let squadPlayers;
  let effectiveSource = source;
  let effectivePicksGw = picksGw;

  if (useDraft) {
    effectiveSource = 'draft';
    effectivePicksGw = targetGw;
    squadPlayers = draft.playerIds
      .map((id) => ctx.byId.get(id))
      .filter(Boolean)
      .map((pred) => ({
        ...pred,
        pickPosition: null,
        multiplier: 1,
        isCaptain: false,
        isViceCaptain: false,
      }));
  } else {
    squadPlayers = picksData.picks
      .map((pick) => {
        const pred = ctx.byId.get(pick.element);
        if (!pred) return null;
        return {
          ...pred,
          pickPosition: pick.position,
          multiplier: pick.multiplier,
          isCaptain: pick.is_captain,
          isViceCaptain: pick.is_vice_captain,
        };
      })
      .filter(Boolean);
  }

  const bankTenths =
    useDraft && draft.bankTenths !== null && draft.bankTenths !== undefined
      ? draft.bankTenths
      : picksData.entry_history?.bank ?? entry.last_deadline_bank ?? 0;

  const resolvedFT =
    freeTransfers !== null
      ? freeTransfers
      : liveTransfers?.limit ?? 1;

  const optimization = optimizeFormation(squadPlayers);
  const transfers = recommendTransfers(squadPlayers, ctx.predictions, {
    bankTenths,
    freeTransfers: resolvedFT,
  });
  const chips = recommendChips(
    squadPlayers,
    optimization,
    transfers,
    history,
    targetGw
  );

  return {
    gwInfo: ctx.gwInfo,
    picksGw: effectivePicksGw,
    source: effectiveSource,
    activeChip: picksData.active_chip || null,
    entry,
    bankTenths,
    squadPlayers,
    optimization,
    transfers,
    chips,
  };
}
