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

export async function analyzeManagerTeam(teamId, { freeTransfers = 1 } = {}) {
  const ctx = await getGameweekContext();
  const managerData = await getLatestManagerSquad(teamId, ctx.bootstrap.events);
  const { entry, history, picksData, picksGw, targetGw } = managerData;

  const squadPlayers = picksData.picks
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

  const bankTenths =
    picksData.entry_history?.bank ?? entry.last_deadline_bank ?? 0;

  const optimization = optimizeFormation(squadPlayers);
  const transfers = recommendTransfers(squadPlayers, ctx.predictions, {
    bankTenths,
    freeTransfers,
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
    picksGw,
    entry,
    bankTenths,
    squadPlayers,
    optimization,
    transfers,
    chips,
  };
}
