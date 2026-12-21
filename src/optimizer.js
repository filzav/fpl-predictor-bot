const VALID_FORMATIONS = [
  { name: '3-4-3', def: 3, mid: 4, fwd: 3 },
  { name: '3-5-2', def: 3, mid: 5, fwd: 2 },
  { name: '4-3-3', def: 4, mid: 3, fwd: 3 },
  { name: '4-4-2', def: 4, mid: 4, fwd: 2 },
  { name: '4-5-1', def: 4, mid: 5, fwd: 1 },
  { name: '5-3-2', def: 5, mid: 3, fwd: 2 },
  { name: '5-4-1', def: 5, mid: 4, fwd: 1 },
];

/**
 * Given a user's 15-player squad (enriched with predictions & pick info),
 * find the mathematically optimal FPL formation, Starting XI, Bench order,
 * Captain, Vice-Captain, and diff vs current lineup.
 */
export function optimizeFormation(squadPlayers) {
  const byPos = {
    1: squadPlayers.filter((p) => p.positionId === 1).sort((a, b) => b.xP - a.xP),
    2: squadPlayers.filter((p) => p.positionId === 2).sort((a, b) => b.xP - a.xP),
    3: squadPlayers.filter((p) => p.positionId === 3).sort((a, b) => b.xP - a.xP),
    4: squadPlayers.filter((p) => p.positionId === 4).sort((a, b) => b.xP - a.xP),
  };

  const startingGk = byPos[1][0];
  const benchGk = byPos[1][1];

  let best = null;

  for (const f of VALID_FORMATIONS) {
    if (byPos[2].length < f.def || byPos[3].length < f.mid || byPos[4].length < f.fwd) {
      continue;
    }

    const starters = [
      startingGk,
      ...byPos[2].slice(0, f.def),
      ...byPos[3].slice(0, f.mid),
      ...byPos[4].slice(0, f.fwd),
    ].filter(Boolean);

    const benchOutfield = [
      ...byPos[2].slice(f.def),
      ...byPos[3].slice(f.mid),
      ...byPos[4].slice(f.fwd),
    ].sort((a, b) => b.xP - a.xP);

    const bench = [benchGk, ...benchOutfield].filter(Boolean);

    const startersBaseXP = starters.reduce((sum, p) => sum + p.xP, 0);
    const sortedForCap = [...starters].sort((a, b) => b.xP - a.xP);
    const captain = sortedForCap[0];
    const viceCaptain = sortedForCap[1];
    // Total expected points includes Captain's 2x bonus
    const totalXP = Number((startersBaseXP + (captain?.xP || 0)).toFixed(2));
    const benchXP = Number(bench.reduce((sum, p) => sum + p.xP, 0).toFixed(2));

    if (!best || totalXP > best.totalXP) {
      best = {
        formation: f.name,
        starters,
        bench,
        captain,
        viceCaptain,
        totalXP,
        benchXP,
      };
    }
  }

  // Compare against current Starting XI (pickPosition <= 11)
  const currentStarters = squadPlayers.filter((p) => p.pickPosition && p.pickPosition <= 11);
  const currentFormation = currentStarters.length === 11
    ? `${currentStarters.filter((p) => p.positionId === 2).length}-${currentStarters.filter((p) => p.positionId === 3).length}-${currentStarters.filter((p) => p.positionId === 4).length}`
    : null;

  const currentCap = currentStarters.find((p) => p.isCaptain);
  const currentTotalXP = currentStarters.length === 11
    ? Number(
        (
          currentStarters.reduce((s, p) => s + p.xP, 0) +
          (currentCap?.xP || 0)
        ).toFixed(2)
      )
    : null;

  const bestStarterIds = new Set(best.starters.map((p) => p.id));
  const currentStarterIds = new Set(currentStarters.map((p) => p.id));

  const moveIn = best.starters.filter((p) => !currentStarterIds.has(p.id));
  const moveOut = currentStarters.filter((p) => !bestStarterIds.has(p.id));

  return {
    ...best,
    currentFormation,
    currentTotalXP,
    xpGainVsCurrent:
      currentTotalXP !== null ? Number((best.totalXP - currentTotalXP).toFixed(2)) : null,
    formationChanged: Boolean(currentFormation && currentFormation !== best.formation),
    moveIn,
    moveOut,
  };
}

/**
 * Score how urgently a player in the user's squad should be sold.
 * Higher score = bigger problem.
 */
function getProblemScore(player) {
  let score = 0;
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
 * Recommend transfers (sell/buy) respecting budget and max 3 players per club.
 */
export function recommendTransfers(
  squadPlayers,
  allPredictions,
  { bankTenths = 0, freeTransfers = 1 } = {}
) {
  const squadIds = new Set(squadPlayers.map((p) => p.id));
  const clubCounts = new Map();
  for (const p of squadPlayers) {
    clubCounts.set(p.teamId, (clubCounts.get(p.teamId) || 0) + 1);
  }

  // Compute current optimal XI baseline so bench fodder upgrades are scored realistically
  const currentOpt = optimizeFormation(squadPlayers);
  const starterIds = new Set(currentOpt.starters.map((p) => p.id));
  const startingGkXP3 =
    currentOpt.starters.find((p) => p.positionId === 1)?.xP3 ?? 0;
  const weakestOutfieldStarterXP3 = Math.min(
    ...currentOpt.starters.filter((p) => p.positionId !== 1).map((p) => p.xP3)
  );

  // Flag problem players in squad
  const flaggedPlayers = squadPlayers
    .map((p) => {
      const { score, reasons } = getProblemScore(p);
      // Cheap bench fodder (e.g. £4.0m backup GKP/DEF) is intentional in FPL, not an urgent problem
      const isCheapBenchFodder = !starterIds.has(p.id) && p.priceTenths <= 45;
      const adjustedScore = isCheapBenchFodder ? Math.min(score, 5) : score;
      return { player: p, problemScore: adjustedScore, reasons, isStarter: starterIds.has(p.id) };
    })
    .sort((a, b) => b.problemScore - a.problemScore || a.player.xP3 - b.player.xP3);

  // Evaluate single-transfer upgrades for every player in squad
  const singleMoves = [];

  for (const { player: outPlayer, problemScore, reasons, isStarter } of flaggedPlayers) {
    const maxBudget = outPlayer.priceTenths + bankTenths;

    const candidates = allPredictions
      .filter((cand) => {
        if (cand.positionId !== outPlayer.positionId) return false;
        if (squadIds.has(cand.id)) return false;
        if (cand.priceTenths > maxBudget) return false;
        if (cand.playProb < 0.75) return false;
        if (cand.isBGW) return false;

        // Check max 3 players per club rule after removing outPlayer
        const currentClubCount = clubCounts.get(cand.teamId) || 0;
        const effectiveCount =
          cand.teamId === outPlayer.teamId ? currentClubCount - 1 : currentClubCount;
        if (effectiveCount >= 3) return false;

        return true;
      })
      .sort((a, b) => b.xP3 - a.xP3 || b.xP - a.xP)
      .slice(0, 3);

    for (const inPlayer of candidates) {
      // Effective 3GW gain: if selling a bench player, compare incoming player against the starter they would displace
      const baselineXP3 = isStarter
        ? outPlayer.xP3
        : outPlayer.positionId === 1
          ? Math.max(outPlayer.xP3, startingGkXP3)
          : Math.max(outPlayer.xP3, weakestOutfieldStarterXP3);

      const deltaXP1 = Number((inPlayer.xP - outPlayer.xP).toFixed(2));
      const deltaXP3 = Number((inPlayer.xP3 - baselineXP3).toFixed(2));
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
    }
  }

  // Keep best 1 move per unique outPlayer, sorted by impact
  const seenOut = new Set();
  const topSingleMoves = [];
  for (const move of singleMoves.sort((a, b) => b.score - a.score)) {
    if (seenOut.has(move.out.id)) continue;
    seenOut.add(move.out.id);
    topSingleMoves.push(move);
    if (topSingleMoves.length >= 5) break;
  }

  // Evaluate best 2-transfer combination (distinct out & in, total budget respected)
  let bestDoubleMove = null;
  for (let i = 0; i < Math.min(topSingleMoves.length, 4); i++) {
    for (let j = i + 1; j < Math.min(topSingleMoves.length, 5); j++) {
      const m1 = topSingleMoves[i];
      const m2 = topSingleMoves[j];
      if (m1.out.id === m2.out.id || m1.in.id === m2.in.id) continue;

      const netCost =
        m1.in.priceTenths + m2.in.priceTenths - (m1.out.priceTenths + m2.out.priceTenths);
      if (netCost > bankTenths) continue;

      // Verify club limit for combined move
      const tempClubs = new Map(clubCounts);
      tempClubs.set(m1.out.teamId, (tempClubs.get(m1.out.teamId) || 1) - 1);
      tempClubs.set(m2.out.teamId, (tempClubs.get(m2.out.teamId) || 1) - 1);
      tempClubs.set(m1.in.teamId, (tempClubs.get(m1.in.teamId) || 0) + 1);
      tempClubs.set(m2.in.teamId, (tempClubs.get(m2.in.teamId) || 0) + 1);
      if ([...tempClubs.values()].some((c) => c > 3)) continue;

      const hitCost = freeTransfers >= 2 ? 0 : 4;
      const totalDeltaXP3 = Number((m1.deltaXP3 + m2.deltaXP3 - hitCost).toFixed(2));
      const totalDeltaXP1 = Number((m1.deltaXP1 + m2.deltaXP1 - hitCost).toFixed(2));

      if (!bestDoubleMove || totalDeltaXP3 > bestDoubleMove.netDeltaXP3) {
        bestDoubleMove = {
          moves: [m1, m2],
          hitCost,
          netDeltaXP1: totalDeltaXP1,
          netDeltaXP3: totalDeltaXP3,
          remainingBankTenths: bankTenths - netCost,
        };
      }
    }
  }

  // High-level tactical advice
  const urgentProblems = flaggedPlayers.filter((f) => f.problemScore >= 20);
  let advice = 'Simpan Free Transfer (Roll FT) — skuad kamu sudah solid untuk GW ini.';

  if (topSingleMoves.length > 0) {
    const best1 = topSingleMoves[0];
    if (
      bestDoubleMove &&
      ((freeTransfers >= 2 && bestDoubleMove.netDeltaXP3 > best1.deltaXP3 + 1.5) ||
        (freeTransfers < 2 && bestDoubleMove.netDeltaXP3 > best1.deltaXP3 + 3.0))
    ) {
      advice =
        bestDoubleMove.hitCost > 0
          ? `Layak lakukan 2 transfer (termasuk hit -4 poin) karena proyeksi net +${bestDoubleMove.netDeltaXP3} xP dalam 3 GW.`
          : `Gunakan 2 Free Transfer untuk merombak 2 posisi sekaligus (+${bestDoubleMove.netDeltaXP3} xP dalam 3 GW).`;
    } else if (best1.deltaXP3 >= 3.0 || best1.problemScore >= 25) {
      advice = `Lakukan 1 transfer prioritas: Jual ${best1.out.webName} → Beli ${best1.in.webName} (+${best1.deltaXP3} xP dalam 3 GW).`;
    }
  }

  return {
    bankTenths,
    freeTransfers,
    urgentProblems,
    flaggedPlayers,
    topSingleMoves,
    bestDoubleMove,
    advice,
  };
}

/**
 * Evaluate FPL Power-Ups / Chips: Wildcard, Free Hit, Bench Boost, Triple Captain.
 */
export function recommendChips(squadPlayers, optimization, transferAnalysis, history, targetGw) {
  const usedChips = history?.chips || [];
  const hasUsed = (name) => usedChips.some((c) => c.name === name);

  // Wildcard has 2 windows: WC1 (GW1-GW19), WC2 (GW20-GW38)
  const wcUsedInHalf = usedChips.some((c) => {
    if (c.name !== 'wildcard') return false;
    return targetGw <= 19 ? c.event <= 19 : c.event >= 20;
  });

  const availability = {
    wildcard: !wcUsedInHalf,
    freehit: !hasUsed('freehit'),
    bboost: !hasUsed('bboost'),
    '3xc': !hasUsed('3xc'),
  };

  const results = [];

  // 1. Triple Captain
  const cap = optimization.captain;
  const tcScore = !availability['3xc']
    ? -1
    : cap.isDGW && cap.xP >= 11.5
      ? 95
      : cap.isDGW && cap.xP >= 9.0
        ? 80
        : cap.xP >= 8.5 && cap.avgFdr <= 2
          ? 70
          : Math.round(cap.xP * 6);
  results.push({
    key: '3xc',
    name: 'Triple Captain (TC)',
    available: availability['3xc'],
    score: tcScore,
    recommended: availability['3xc'] && tcScore >= 75,
    reason: !availability['3xc']
      ? 'Sudah terpakai musim ini.'
      : cap.isDGW
        ? `${cap.webName} punya Double GW (${cap.fixturesLabel}) dengan prediksi ${cap.xP} xP!`
        : `Kapten terbaik ${cap.webName} (${cap.fixturesLabel}) prediksi ${cap.xP} xP — lebih optimal disimpan untuk Double GW.`,
  });

  // 2. Bench Boost
  const benchFitCount = optimization.bench.filter((p) => p.playProb >= 0.75 && !p.isBGW).length;
  const benchDgwCount = optimization.bench.filter((p) => p.isDGW).length;
  const bbScore = !availability.bboost
    ? -1
    : benchFitCount === 4 && optimization.benchXP >= 18
      ? 92
      : benchFitCount === 4 && optimization.benchXP >= 14.5
        ? 75
        : Math.round(optimization.benchXP * 3.8);
  results.push({
    key: 'bboost',
    name: 'Bench Boost (BB)',
    available: availability.bboost,
    score: bbScore,
    recommended: availability.bboost && bbScore >= 75,
    reason: !availability.bboost
      ? 'Sudah terpakai musim ini.'
      : `Total prediksi cadangan ${optimization.benchXP} xP (${benchFitCount}/4 pemain fit${benchDgwCount ? `, ${benchDgwCount} DGW` : ''}). ${
          bbScore >= 75
            ? 'Semua cadangan berpeluang main & poin tinggi!'
            : 'Sebaiknya tunggu saat 4 pemain cadangan fit semua / Double GW (target ≥ 15–18 xP).'
        }`,
  });

  // 3. Free Hit
  const bgwOrOutCount = squadPlayers.filter((p) => p.isBGW || p.playProb === 0).length;
  const starterBgwOrOut = optimization.starters.filter((p) => p.isBGW || p.playProb === 0).length;
  const fhScore = !availability.freehit
    ? -1
    : starterBgwOrOut >= 4 || bgwOrOutCount >= 6
      ? 90
      : starterBgwOrOut >= 3
        ? 72
        : bgwOrOutCount * 10;
  results.push({
    key: 'freehit',
    name: 'Free Hit (FH)',
    available: availability.freehit,
    score: fhScore,
    recommended: availability.freehit && fhScore >= 72,
    reason: !availability.freehit
      ? 'Sudah terpakai musim ini.'
      : starterBgwOrOut >= 3
        ? `Ada ${starterBgwOrOut} pemain inti (${bgwOrOutCount} total skuad) yang Blank GW/absen di GW${targetGw}. Cocok pakai Free Hit!`
        : `Hanya ${starterBgwOrOut} pemain inti yang absen/Blank GW. Simpan Free Hit untuk Blank GW besar atau DGW spesial.`,
  });

  // 4. Wildcard
  const problemCount = transferAnalysis.flaggedPlayers.filter((f) => f.problemScore >= 18).length;
  const severeCount = transferAnalysis.flaggedPlayers.filter((f) => f.problemScore >= 25).length;
  const wcScore = !availability.wildcard
    ? -1
    : problemCount >= 6 || severeCount >= 4
      ? 90
      : problemCount >= 5
        ? 76
        : problemCount * 12;
  results.push({
    key: 'wildcard',
    name: `Wildcard (${targetGw <= 19 ? 'Paruh 1' : 'Paruh 2'})`,
    available: availability.wildcard,
    score: wcScore,
    recommended: availability.wildcard && wcScore >= 76,
    reason: !availability.wildcard
      ? `Wildcard paruh ${targetGw <= 19 ? 'pertama' : 'kedua'} sudah terpakai.`
      : problemCount >= 5
        ? `Terdeteksi ${problemCount} pemain bermasalah (${severeCount} cedera/BGW/parah) di skuad untuk 3 GW ke depan. Saatnya rombak total pakai Wildcard!`
        : `Hanya ${problemCount} pemain yang bermasalah — masih cukup ditangani dengan Free Transfer biasa.`,
  });

  const bestChip = [...results]
    .filter((r) => r.recommended)
    .sort((a, b) => b.score - a.score)[0] || null;

  return {
    targetGw,
    usedChips,
    chips: results,
    bestChip,
    summary: bestChip
      ? `Rekomendasi GW${targetGw}: Aktifkan ${bestChip.name}!`
      : `Rekomendasi GW${targetGw}: HOLD (Simpan semua chip dulu, belum ada momen optimal).`,
  };
}
