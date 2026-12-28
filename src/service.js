import {
  getBootstrapData,
  getCacheEpoch,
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
import { getUserDraft } from './userStore.js';

/** @type {{ epoch: number, bootstrap: any, fixtures: any, value: any } | null} */
let memoizedCtx = null;

export async function getGameweekContext() {
  const epoch = getCacheEpoch();
  const [bootstrap, fixtures] = await Promise.all([
    getBootstrapData(),
    getFixtures(),
  ]);

  if (
    memoizedCtx &&
    memoizedCtx.epoch === epoch &&
    memoizedCtx.bootstrap === bootstrap &&
    memoizedCtx.fixtures === fixtures
  ) {
    return memoizedCtx.value;
  }

  const gwInfo = resolveGameweeks(bootstrap.events);
  const { predictions, byId } = buildAllPredictions(
    bootstrap,
    fixtures,
    gwInfo.targetGw
  );

  const value = {
    bootstrap,
    gwInfo,
    predictions,
    byId,
  };

  memoizedCtx = { epoch, bootstrap, fixtures, value };
  return value;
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

  if (a.id === b.id) {
    return {
      gwInfo: ctx.gwInfo,
      error: true,
      samePlayer: a,
    };
  }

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
  /** @type {number | null} */
  let bankTenths = null;

  const rawTokens = rawText
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const tokens = [];
  for (const token of rawTokens) {
    const bankMatch = token.match(/^bank\s*[:=]?\s*£?(\d+(?:\.\d+)?)\s*m?$/i);
    if (bankMatch) {
      bankTenths = Math.round(parseFloat(bankMatch[1]) * 10);
      continue;
    }
    tokens.push(token);
  }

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
    bankTenths,
    counts,
    notFound,
    duplicates,
    isValidComposition,
  };
}

/**
 * @param {number} teamId
 * @param {{
 *   freeTransfers?: number | null,
 *   draft?: { targetGw: number, playerIds: number[], bankTenths?: number | null } | null,
 *   telegramUserId?: number | string | null,
 *   includeTransfers?: boolean,
 *   includeChips?: boolean
 * }} [options]
 * @returns {Promise<import('./types.js').ManagerAnalysis>}
 */
export async function analyzeManagerTeam(
  teamId,
  {
    freeTransfers = null,
    draft = null,
    telegramUserId = null,
    includeTransfers = true,
    includeChips = true,
  } = {}
) {
  const ctx = await getGameweekContext();
  const targetGw = ctx.gwInfo.targetGw;

  // Auto-expire stale drafts when telegramUserId is known
  const resolvedDraft =
    draft !== null
      ? draft
      : telegramUserId !== null
        ? getUserDraft(telegramUserId, targetGw)
        : null;

  const managerData = await getLatestManagerSquad(teamId, ctx.bootstrap.events, {
    telegramUserId,
    includeHistory: includeChips,
  });
  const { entry, history, picksData, liveTransfers, picksGw, source } = managerData;

  const useDraft =
    source !== 'live' &&
    resolvedDraft &&
    resolvedDraft.targetGw === targetGw &&
    Array.isArray(resolvedDraft.playerIds) &&
    resolvedDraft.playerIds.length === 15;

  let squadPlayers;
  /** @type {'live' | 'draft' | 'public'} */
  let effectiveSource = source;
  let effectivePicksGw = picksGw;

  if (useDraft) {
    effectiveSource = 'draft';
    effectivePicksGw = targetGw;
    squadPlayers = resolvedDraft.playerIds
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
    useDraft && resolvedDraft.bankTenths !== null && resolvedDraft.bankTenths !== undefined
      ? resolvedDraft.bankTenths
      : picksData.entry_history?.bank ?? entry.last_deadline_bank ?? 0;

  const activeChip = picksData.active_chip || null;
  const resolvedFT =
    freeTransfers !== null
      ? freeTransfers
      : liveTransfers?.limit ?? 1;

  const optimization = optimizeFormation(squadPlayers);
  const transfers =
    includeTransfers || includeChips
      ? recommendTransfers(squadPlayers, ctx.predictions, {
          bankTenths,
          freeTransfers: resolvedFT,
          optimization,
          activeChip,
        })
      : null;

  const chips = includeChips
    ? recommendChips(squadPlayers, optimization, transfers, history, targetGw, {
        activeChip,
      })
    : null;

  return {
    gwInfo: ctx.gwInfo,
    picksGw: effectivePicksGw,
    source: effectiveSource,
    activeChip,
    entry,
    bankTenths,
    squadPlayers,
    optimization,
    transfers,
    chips,
  };
}
