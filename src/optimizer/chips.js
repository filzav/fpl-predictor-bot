import { CHIP_LABELS } from './transfers.js';

/**
 * @typedef {import('../types.js').SquadPlayer} SquadPlayer
 * @typedef {import('../types.js').FormationOptimization} FormationOptimization
 * @typedef {import('../types.js').TransferRecommendation} TransferRecommendation
 * @typedef {import('../types.js').ChipEvaluation} ChipEvaluation
 * @typedef {import('../types.js').ChipRecommendation} ChipRecommendation
 */

/**
 * Evaluate FPL Power-Ups / Chips: Wildcard, Free Hit, Bench Boost, Triple Captain.
 * @param {SquadPlayer[]} squadPlayers
 * @param {FormationOptimization} optimization
 * @param {TransferRecommendation | null} transferAnalysis
 * @param {{ chips?: Array<{ name: string, event: number }> } | null | undefined} history
 * @param {number} targetGw
 * @param {{ activeChip?: string | null }} [options]
 * @returns {ChipRecommendation}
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
  /** @param {string} name */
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

  /** @type {ChipEvaluation[]} */
  const results = [];

  // 1. Triple Captain
  const cap = optimization.captain;
  const tcScore =
    !availability['3xc'] || !cap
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
