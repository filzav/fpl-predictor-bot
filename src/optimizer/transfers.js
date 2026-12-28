import { optimizeFormation } from './formation.js';

/**
 * @typedef {import('../types.js').PlayerPrediction} PlayerPrediction
 * @typedef {import('../types.js').SquadPlayer} SquadPlayer
 * @typedef {import('../types.js').FormationOptimization} FormationOptimization
 * @typedef {import('../types.js').TransferMove} TransferMove
 * @typedef {import('../types.js').DoubleTransferMove} DoubleTransferMove
 * @typedef {import('../types.js').TransferRecommendation} TransferRecommendation
 */

/** @type {Record<string, string>} */
export const CHIP_LABELS = {
  wildcard: 'Wildcard',
  freehit: 'Free Hit',
  bboost: 'Bench Boost',
  '3xc': 'Triple Captain',
};

/**
 * Score how urgently a player in the user's squad should be sold.
 * @param {SquadPlayer} player
 * @returns {{ score: number, reasons: string[] }}
 */
function getProblemScore(player) {
  let score = 0;
  /** @type {string[]} */
  const reasons = [];

  if (player.playProb === 0) {
    score += 50;
    reasons.push(player.statusLabel);
  } else if (player.playProb < 0.75) {
    score += 22;
    reasons.push(player.statusLabel);
  }

  if (player.isBGW) {
    score += 25;
    reasons.push('Blank GW');
  }

  if (player.nailedness < 0.4 && player.priceTenths >= 50) {
    score += 18;
    reasons.push('Menit main minim');
  }

  if (player.xP3 < 7.5 && player.priceTenths >= 55) {
    score += 15;
    reasons.push(`xP 3GW rendah (${player.xP3})`);
  } else if (player.xP3 < 5.5) {
    score += 10;
    reasons.push(`xP 3GW rendah (${player.xP3})`);
  }

  if (player.avgFdrNext3 >= 3.8) {
    score += 8;
    reasons.push(`Jadwal berat (FDR ${player.avgFdrNext3})`);
  }

  if (player.form <= 1.5 && player.minutes >= 90) {
    score += 8;
    reasons.push(`Form jeblok (${player.form})`);
  }

  return { score, reasons };
}

/**
 * Check if club counts remain <= 3 after applying an array of { out, in } moves.
 * @param {Map<number, number>} clubCounts
 * @param {Array<{ out: { teamId: number }, in: { teamId: number } }>} moves
 * @returns {boolean}
 */
function respectsClubLimit(clubCounts, moves) {
  const temp = new Map(clubCounts);
  for (const m of moves) {
    temp.set(m.out.teamId, (temp.get(m.out.teamId) || 1) - 1);
  }
  for (const m of moves) {
    const nextCount = (temp.get(m.in.teamId) || 0) + 1;
    if (nextCount > 3) return false;
    temp.set(m.in.teamId, nextCount);
  }
  return true;
}

/**
 * Recommend transfers (sell/buy) respecting budget, max 3 players per club,
 * and active chips (Wildcard/Free Hit = unlimited transfers, 0 hit cost).
 * @param {SquadPlayer[]} squadPlayers
 * @param {PlayerPrediction[]} allPredictions
 * @param {{ bankTenths?: number, freeTransfers?: number, optimization?: FormationOptimization | null, activeChip?: string | null }} [options]
 * @returns {TransferRecommendation}
 */
export function recommendTransfers(
  squadPlayers,
  allPredictions,
  { bankTenths = 0, freeTransfers = 1, optimization = null, activeChip = null } = {}
) {
  const isUnlimitedTransfers = activeChip === 'wildcard' || activeChip === 'freehit';
  const squadIds = new Set(squadPlayers.map((p) => p.id));
  /** @type {Map<number, number>} */
  const clubCounts = new Map();
  for (const p of squadPlayers) {
    clubCounts.set(p.teamId, (clubCounts.get(p.teamId) || 0) + 1);
  }

  const currentOpt = optimization || optimizeFormation(squadPlayers);
  const starterIds = new Set(currentOpt.starters.map((p) => p.id));

  const startingGk = currentOpt.starters.find((p) => p.positionId === 1);
  const startingGkXP3 = startingGk?.xP3 ?? 0;
  const startingGkXP1 = startingGk?.xP ?? 0;

  const outfieldStarters = currentOpt.starters.filter((p) => p.positionId !== 1);
  const weakestOutfieldStarterXP3 = outfieldStarters.length
    ? Math.min(...outfieldStarters.map((p) => p.xP3))
    : 0;
  const weakestOutfieldStarterXP1 = outfieldStarters.length
    ? Math.min(...outfieldStarters.map((p) => p.xP))
    : 0;

  /** @type {Record<number, PlayerPrediction[]>} */
  const candidatesByPos = { 1: [], 2: [], 3: [], 4: [] };
  for (const cand of allPredictions) {
    if (squadIds.has(cand.id)) continue;
    if (cand.playProb < 0.75 || cand.isBGW) continue;
    if (candidatesByPos[cand.positionId]) {
      candidatesByPos[cand.positionId].push(cand);
    }
  }
  for (const pos of [1, 2, 3, 4]) {
    candidatesByPos[pos].sort((a, b) => b.xP3 - a.xP3 || b.xP - a.xP);
  }

  const flaggedPlayers = squadPlayers
    .map((p) => {
      const { score, reasons } = getProblemScore(p);
      const isCheapBenchFodder = !starterIds.has(p.id) && p.priceTenths <= 45;
      const adjustedScore = isCheapBenchFodder ? Math.min(score, 5) : score;
      return {
        player: p,
        problemScore: adjustedScore,
        reasons,
        isStarter: starterIds.has(p.id),
      };
    })
    .sort((a, b) => b.problemScore - a.problemScore || a.player.xP3 - b.player.xP3);

  /**
   * @param {SquadPlayer} outPlayer
   * @param {boolean} isStarter
   */
  const getBaseline = (outPlayer, isStarter) => {
    if (isStarter) {
      return { xp1: outPlayer.xP, xp3: outPlayer.xP3 };
    }
    if (outPlayer.positionId === 1) {
      return {
        xp1: Math.max(outPlayer.xP, startingGkXP1),
        xp3: Math.max(outPlayer.xP3, startingGkXP3),
      };
    }
    return {
      xp1: Math.max(outPlayer.xP, weakestOutfieldStarterXP1),
      xp3: Math.max(outPlayer.xP3, weakestOutfieldStarterXP3),
    };
  };

  /** @type {TransferMove[]} */
  const singleMoves = [];

  for (const { player: outPlayer, problemScore, reasons, isStarter } of flaggedPlayers) {
    const maxBudget = outPlayer.priceTenths + bankTenths;
    const posPool = candidatesByPos[outPlayer.positionId] || [];
    const baseline = getBaseline(outPlayer, isStarter);

    let taken = 0;
    for (const inPlayer of posPool) {
      if (inPlayer.priceTenths > maxBudget) continue;

      const currentClubCount = clubCounts.get(inPlayer.teamId) || 0;
      const effectiveCount =
        inPlayer.teamId === outPlayer.teamId ? currentClubCount - 1 : currentClubCount;
      if (effectiveCount >= 3) continue;

      const deltaXP1 = Number((inPlayer.xP - baseline.xp1).toFixed(2));
      const deltaXP3 = Number((inPlayer.xP3 - baseline.xp3).toFixed(2));
      if (deltaXP3 <= 1.2 && problemScore < 20) continue;

      const remainingBank = maxBudget - inPlayer.priceTenths;
      const starterBonus = isStarter ? 2.0 : 0;
      singleMoves.push({
        out: outPlayer,
        in: inPlayer,
        deltaXP1,
        deltaXP3,
        remainingBankTenths: remainingBank,
        problemScore,
        reasons: reasons.length ? reasons : ['Upgrade xP & jadwal'],
        score: Number((deltaXP3 + problemScore * 0.15 + starterBonus).toFixed(2)),
      });

      taken++;
      if (taken >= 3) break;
    }
  }

  const seenOut = new Set();
  /** @type {TransferMove[]} */
  const topSingleMoves = [];
  for (const move of singleMoves.sort((a, b) => b.score - a.score)) {
    if (seenOut.has(move.out.id)) continue;
    seenOut.add(move.out.id);
    topSingleMoves.push(move);
    if (topSingleMoves.length >= 5) break;
  }

  const hitCost = isUnlimitedTransfers || freeTransfers >= 2 ? 0 : 4;
  /** @type {DoubleTransferMove | null} */
  let bestDoubleMove = null;

  /**
   * @param {TransferMove} m1
   * @param {TransferMove} m2
   */
  const considerDouble = (m1, m2) => {
    if (m1.out.id === m2.out.id || m1.in.id === m2.in.id) return;
    const netCost =
      m1.in.priceTenths + m2.in.priceTenths - (m1.out.priceTenths + m2.out.priceTenths);
    if (netCost > bankTenths) return;
    if (!respectsClubLimit(clubCounts, [m1, m2])) return;

    const totalDeltaXP3 = Number((m1.deltaXP3 + m2.deltaXP3 - hitCost).toFixed(2));
    const totalDeltaXP1 = Number((m1.deltaXP1 + m2.deltaXP1 - hitCost).toFixed(2));
    if (totalDeltaXP3 <= 0) return;

    if (!bestDoubleMove || totalDeltaXP3 > bestDoubleMove.netDeltaXP3) {
      bestDoubleMove = {
        moves: [m1, m2],
        hitCost,
        netDeltaXP1: totalDeltaXP1,
        netDeltaXP3: totalDeltaXP3,
        remainingBankTenths: bankTenths - netCost,
      };
    }
  };

  for (let i = 0; i < Math.min(topSingleMoves.length, 4); i++) {
    for (let j = i + 1; j < Math.min(topSingleMoves.length, 5); j++) {
      considerDouble(topSingleMoves[i], topSingleMoves[j]);
    }
  }

  // Evaluate classic FPL "Downgrade expensive player + Upgrade another player" combos
  const downgradeCandidates = flaggedPlayers
    .filter((f) => f.player.priceTenths >= 75)
    .slice(0, 3);

  for (const { player: dgOut, isStarter: dgIsStarter } of downgradeCandidates) {
    const posPool = candidatesByPos[dgOut.positionId] || [];
    const cheapEnabler = posPool.find(
      (c) =>
        c.priceTenths <= dgOut.priceTenths - 15 &&
        c.nailedness >= 0.55 &&
        respectsClubLimit(clubCounts, [{ out: dgOut, in: c }])
    );
    if (!cheapEnabler) continue;

    const freedFunds = dgOut.priceTenths - cheapEnabler.priceTenths;
    const dgBase = getBaseline(dgOut, dgIsStarter);
    /** @type {TransferMove} */
    const dgMove = {
      out: dgOut,
      in: cheapEnabler,
      deltaXP1: Number((cheapEnabler.xP - dgBase.xp1).toFixed(2)),
      deltaXP3: Number((cheapEnabler.xP3 - dgBase.xp3).toFixed(2)),
      remainingBankTenths: bankTenths + freedFunds,
      problemScore: 0,
      reasons: ['Bebaskan dana'],
      score: 0,
    };

    for (const { player: upOut, isStarter: upIsStarter } of flaggedPlayers.slice(0, 5)) {
      if (upOut.id === dgOut.id) continue;
      const expandedBudget = upOut.priceTenths + bankTenths + freedFunds;
      const upPool = candidatesByPos[upOut.positionId] || [];
      const upBase = getBaseline(upOut, upIsStarter);

      for (const upIn of upPool) {
        if (upIn.id === cheapEnabler.id) continue;
        if (upIn.priceTenths > expandedBudget) continue;
        if (upIn.priceTenths <= upOut.priceTenths + bankTenths) break;
        /** @type {TransferMove} */
        const upMove = {
          out: upOut,
          in: upIn,
          deltaXP1: Number((upIn.xP - upBase.xp1).toFixed(2)),
          deltaXP3: Number((upIn.xP3 - upBase.xp3).toFixed(2)),
          remainingBankTenths: expandedBudget - upIn.priceTenths,
          problemScore: 0,
          reasons: ['Upgrade premium'],
          score: 0,
        };
        considerDouble(dgMove, upMove);
        break;
      }
    }
  }

  let advice = 'Simpan Free Transfer (Roll FT) — skuad kamu sudah solid untuk GW ini.';
  const doubleMove = /** @type {DoubleTransferMove | null} */ (bestDoubleMove);

  if (topSingleMoves.length > 0) {
    const best1 = topSingleMoves[0];
    if (
      doubleMove &&
      ((isUnlimitedTransfers && doubleMove.netDeltaXP3 > best1.deltaXP3 + 1.0) ||
        (freeTransfers >= 2 && doubleMove.netDeltaXP3 > best1.deltaXP3 + 1.5) ||
        (!isUnlimitedTransfers &&
          freeTransfers < 2 &&
          doubleMove.netDeltaXP3 > best1.deltaXP3 + 3.0))
    ) {
      if (isUnlimitedTransfers) {
        const chipLabel = (activeChip && CHIP_LABELS[activeChip]) || 'Chip';
        advice = `${chipLabel} aktif (transfer gratis!): pertimbangkan rombak 2 posisi ini (+${doubleMove.netDeltaXP3} xP dalam 3 GW).`;
      } else if (doubleMove.hitCost > 0) {
        advice = `Layak lakukan 2 transfer (termasuk hit -4 poin) karena proyeksi net +${doubleMove.netDeltaXP3} xP dalam 3 GW.`;
      } else {
        advice = `Gunakan 2 Free Transfer untuk merombak 2 posisi sekaligus (+${doubleMove.netDeltaXP3} xP dalam 3 GW).`;
      }
    } else if (best1.deltaXP3 >= 3.0 || best1.problemScore >= 25) {
      advice = `Lakukan 1 transfer prioritas: Jual ${best1.out.webName} → Beli ${best1.in.webName} (+${best1.deltaXP3} xP dalam 3 GW).`;
    }
  }

  return {
    bankTenths,
    freeTransfers,
    isUnlimitedTransfers,
    activeChip,
    flaggedPlayers,
    topSingleMoves,
    bestDoubleMove: doubleMove,
    advice,
  };
}
