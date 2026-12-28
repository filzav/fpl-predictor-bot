const VALID_FORMATIONS = [
  { name: '3-4-3', def: 3, mid: 4, fwd: 3 },
  { name: '3-5-2', def: 3, mid: 5, fwd: 2 },
  { name: '4-3-3', def: 4, mid: 3, fwd: 3 },
  { name: '4-4-2', def: 4, mid: 4, fwd: 2 },
  { name: '4-5-1', def: 4, mid: 5, fwd: 1 },
  { name: '5-3-2', def: 5, mid: 3, fwd: 2 },
  { name: '5-4-1', def: 5, mid: 4, fwd: 1 },
];

const CHIP_LABELS = {
  wildcard: 'Wildcard',
  freehit: 'Free Hit',
  bboost: 'Bench Boost',
  '3xc': 'Triple Captain',
};

/**
 * Given a user's squad (normally 15 players enriched with predictions & pick info),
 * find the mathematically optimal FPL formation, Starting XI, Bench order,
 * Captain, Vice-Captain, and diff vs current lineup.
 */
export function optimizeFormation(squadPlayers) {
  const safeSquad = Array.isArray(squadPlayers) ? squadPlayers.filter(Boolean) : [];

  const byPos = {
    1: safeSquad.filter((p) => p.positionId === 1).sort((a, b) => b.xP - a.xP),
    2: safeSquad.filter((p) => p.positionId === 2).sort((a, b) => b.xP - a.xP),
    3: safeSquad.filter((p) => p.positionId === 3).sort((a, b) => b.xP - a.xP),
    4: safeSquad.filter((p) => p.positionId === 4).sort((a, b) => b.xP - a.xP),
  };

  const startingGk = byPos[1][0];
  const benchGk = byPos[1][1];

  let best = null;

  if (startingGk) {
    for (const f of VALID_FORMATIONS) {
      if (byPos[2].length < f.def || byPos[3].length < f.mid || byPos[4].length < f.fwd) {
        continue;
      }

      const starters = [
        startingGk,
        ...byPos[2].slice(0, f.def),
        ...byPos[3].slice(0, f.mid),
        ...byPos[4].slice(0, f.fwd),
      ];

      const benchOutfield = [
        ...byPos[2].slice(f.def),
        ...byPos[3].slice(f.mid),
        ...byPos[4].slice(f.fwd),
      ].sort((a, b) => b.xP - a.xP);

      const bench = [benchGk, ...benchOutfield].filter(Boolean);

      const startersBaseXP = starters.reduce((sum, p) => sum + p.xP, 0);
      const sortedForCap = [...starters].sort((a, b) => b.xP - a.xP);
      const captain = sortedForCap[0] || null;
      const viceCaptain = sortedForCap[1] || null;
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
  }

  // Graceful fallback if squad is incomplete/malformed so callers never crash
  if (!best) {
    const sorted = [...safeSquad].sort((a, b) => b.xP - a.xP);
    const starters = sorted.slice(0, 11);
    const bench = sorted.slice(11);
    const captain = starters[0] || null;
    const viceCaptain = starters[1] || null;
    const defCount = starters.filter((p) => p.positionId === 2).length;
    const midCount = starters.filter((p) => p.positionId === 3).length;
    const fwdCount = starters.filter((p) => p.positionId === 4).length;

    best = {
      formation: `${defCount}-${midCount}-${fwdCount}`,
      starters,
      bench,
      captain,
      viceCaptain,
      totalXP: Number(
        (starters.reduce((sum, p) => sum + p.xP, 0) + (captain?.xP || 0)).toFixed(2)
      ),
      benchXP: Number(bench.reduce((sum, p) => sum + p.xP, 0).toFixed(2)),
    };
  }

  // Compare against current Starting XI (pickPosition <= 11)
  const currentStarters = safeSquad.filter((p) => p.pickPosition && p.pickPosition <= 11);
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
 * Check if club counts remain <= 3 after applying an array of { out, in } moves.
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
 */
export function recommendTransfers(
  squadPlayers,
  allPredictions,
  { bankTenths = 0, freeTransfers = 1, optimization = null, activeChip = null } = {}
) {
  const isUnlimitedTransfers = activeChip === 'wildcard' || activeChip === 'freehit';
  const squadIds = new Set(squadPlayers.map((p) => p.id));
  const clubCounts = new Map();
  for (const p of squadPlayers) {
    clubCounts.set(p.teamId, (clubCounts.get(p.teamId) || 0) + 1);
  }

  // Reuse pre-computed optimization when supplied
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

  // Pre-group & pre-sort eligible replacement candidates by position ONCE (O(N log N) instead of O(15 * N log N))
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

  // Flag problem players in squad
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

  // Evaluate single-transfer upgrades for every player in squad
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

  // Keep best 1 move per unique outPlayer, sorted by impact
  const seenOut = new Set();
  const topSingleMoves = [];
  for (const move of singleMoves.sort((a, b) => b.score - a.score)) {
    if (seenOut.has(move.out.id)) continue;
    seenOut.add(move.out.id);
    topSingleMoves.push(move);
    if (topSingleMoves.length >= 5) break;
  }

  const hitCost = isUnlimitedTransfers || freeTransfers >= 2 ? 0 : 4;
  let bestDoubleMove = null;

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

  // 1) Combine pairs from top single moves
  for (let i = 0; i < Math.min(topSingleMoves.length, 4); i++) {
    for (let j = i + 1; j < Math.min(topSingleMoves.length, 5); j++) {
      considerDouble(topSingleMoves[i], topSingleMoves[j]);
    }
  }

  // 2) Also evaluate classic FPL "Downgrade expensive player + Upgrade another player" combos
  const downgradeCandidates = flaggedPlayers
    .filter((f) => f.player.priceTenths >= 75)
    .slice(0, 3);

  for (const { player: dgOut, isStarter: dgIsStarter } of downgradeCandidates) {
    const posPool = candidatesByPos[dgOut.positionId] || [];
    // Find a nailed cheaper enabler at least £1.5m cheaper
    const cheapEnabler = posPool.find(
      (c) =>
        c.priceTenths <= dgOut.priceTenths - 15 &&
        c.nailedness >= 0.55 &&
        respectsClubLimit(clubCounts, [{ out: dgOut, in: c }])
    );
    if (!cheapEnabler) continue;

    const freedFunds = dgOut.priceTenths - cheapEnabler.priceTenths;
    const dgBase = getBaseline(dgOut, dgIsStarter);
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

    // Try upgrading top 4 targets with the newly freed budget
    for (const { player: upOut, isStarter: upIsStarter } of flaggedPlayers.slice(0, 5)) {
      if (upOut.id === dgOut.id) continue;
      const expandedBudget = upOut.priceTenths + bankTenths + freedFunds;
      const upPool = candidatesByPos[upOut.positionId] || [];
      const upBase = getBaseline(upOut, upIsStarter);

      for (const upIn of upPool) {
        if (upIn.id === cheapEnabler.id) continue;
        if (upIn.priceTenths > expandedBudget) continue;
        if (upIn.priceTenths <= upOut.priceTenths + bankTenths) break; // already covered by single moves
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

  // High-level tactical advice
  let advice = 'Simpan Free Transfer (Roll FT) — skuad kamu sudah solid untuk GW ini.';

  if (topSingleMoves.length > 0) {
    const best1 = topSingleMoves[0];
    if (
      bestDoubleMove &&
      ((isUnlimitedTransfers && bestDoubleMove.netDeltaXP3 > best1.deltaXP3 + 1.0) ||
        (freeTransfers >= 2 && bestDoubleMove.netDeltaXP3 > best1.deltaXP3 + 1.5) ||
        (!isUnlimitedTransfers &&
          freeTransfers < 2 &&
          bestDoubleMove.netDeltaXP3 > best1.deltaXP3 + 3.0))
    ) {
      if (isUnlimitedTransfers) {
        advice = `${CHIP_LABELS[activeChip] || 'Chip'} aktif (transfer gratis!): pertimbangkan rombak 2 posisi ini (+${bestDoubleMove.netDeltaXP3} xP dalam 3 GW).`;
      } else if (bestDoubleMove.hitCost > 0) {
        advice = `Layak lakukan 2 transfer (termasuk hit -4 poin) karena proyeksi net +${bestDoubleMove.netDeltaXP3} xP dalam 3 GW.`;
      } else {
        advice = `Gunakan 2 Free Transfer untuk merombak 2 posisi sekaligus (+${bestDoubleMove.netDeltaXP3} xP dalam 3 GW).`;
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
    bestDoubleMove,
    advice,
  };
}

/**
 * Evaluate FPL Power-Ups / Chips: Wildcard, Free Hit, Bench Boost, Triple Captain.
 */
export function recommendChips(
  squadPlayers,
  optimization,
  transferAnalysis,
  history,
  targetGw,
  { activeChip = null } = {}
) {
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
  const tcScore = !availability['3xc'] || !cap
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
    activeNow: activeChip === '3xc',
    score: tcScore,
    recommended: !activeChip && availability['3xc'] && tcScore >= 75,
    reason:
      activeChip === '3xc'
        ? `Sedang aktif untuk GW${targetGw}!`
        : !availability['3xc']
          ? 'Sudah terpakai musim ini.'
          : !cap
            ? 'Data kapten tidak tersedia.'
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
    activeNow: activeChip === 'bboost',
    score: bbScore,
    recommended: !activeChip && availability.bboost && bbScore >= 75,
    reason:
      activeChip === 'bboost'
        ? `Sedang aktif untuk GW${targetGw}!`
        : !availability.bboost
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
    activeNow: activeChip === 'freehit',
    score: fhScore,
    recommended: !activeChip && availability.freehit && fhScore >= 72,
    reason:
      activeChip === 'freehit'
        ? `Sedang aktif untuk GW${targetGw}!`
        : !availability.freehit
          ? 'Sudah terpakai musim ini.'
          : starterBgwOrOut >= 3
            ? `Ada ${starterBgwOrOut} pemain inti (${bgwOrOutCount} total skuad) yang Blank GW/absen di GW${targetGw}. Cocok pakai Free Hit!`
            : `Hanya ${starterBgwOrOut} pemain inti yang absen/Blank GW. Simpan Free Hit untuk Blank GW besar atau DGW spesial.`,
  });

  // 4. Wildcard
  const flagged = transferAnalysis?.flaggedPlayers || [];
  const problemCount = flagged.filter((f) => f.problemScore >= 18).length;
  const severeCount = flagged.filter((f) => f.problemScore >= 25).length;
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
    activeNow: activeChip === 'wildcard',
    score: wcScore,
    recommended: !activeChip && availability.wildcard && wcScore >= 76,
    reason:
      activeChip === 'wildcard'
        ? `Sedang aktif untuk GW${targetGw}! Maksimalkan transfer gratis sebelum deadline.`
        : !availability.wildcard
          ? `Wildcard paruh ${targetGw <= 19 ? 'pertama' : 'kedua'} sudah terpakai.`
          : problemCount >= 5
            ? `Terdeteksi ${problemCount} pemain bermasalah (${severeCount} cedera/BGW/parah) di skuad untuk 3 GW ke depan. Saatnya rombak total pakai Wildcard!`
            : `Hanya ${problemCount} pemain yang bermasalah — masih cukup ditangani dengan Free Transfer biasa.`,
  });

  const bestChip = activeChip
    ? null
    : [...results].filter((r) => r.recommended).sort((a, b) => b.score - a.score)[0] || null;

  const summary = activeChip
    ? `Chip ${CHIP_LABELS[activeChip] || activeChip} sedang AKTIF di GW${targetGw} (maksimal 1 chip per GW).`
    : bestChip
      ? `Rekomendasi GW${targetGw}: Aktifkan ${bestChip.name}!`
      : `Rekomendasi GW${targetGw}: HOLD (Simpan semua chip dulu, belum ada momen optimal).`;

  return {
    targetGw,
    activeChip,
    usedChips,
    chips: results,
    bestChip,
    summary,
  };
}
