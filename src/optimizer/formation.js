/**
 * @typedef {import('../types.js').SquadPlayer} SquadPlayer
 * @typedef {import('../types.js').FormationOptimization} FormationOptimization
 */

export const VALID_FORMATIONS = [
  { name: '3-4-3', def: 3, mid: 4, fwd: 3 },
  { name: '3-5-2', def: 3, mid: 5, fwd: 2 },
  { name: '4-3-3', def: 4, mid: 3, fwd: 3 },
  { name: '4-4-2', def: 4, mid: 4, fwd: 2 },
  { name: '4-5-1', def: 4, mid: 5, fwd: 1 },
  { name: '5-3-2', def: 5, mid: 3, fwd: 2 },
  { name: '5-4-1', def: 5, mid: 4, fwd: 1 },
];

/**
 * Find the mathematically optimal FPL formation, Starting XI, Bench order,
 * Captain, Vice-Captain, and diff vs current lineup.
 * @param {SquadPlayer[]} squadPlayers
 * @returns {FormationOptimization}
 */
export function optimizeFormation(squadPlayers) {
  const safeSquad = Array.isArray(squadPlayers) ? squadPlayers.filter(Boolean) : [];

  /** @type {Record<number, SquadPlayer[]>} */
  const byPos = {
    1: safeSquad.filter((p) => p.positionId === 1).sort((a, b) => b.xP - a.xP),
    2: safeSquad.filter((p) => p.positionId === 2).sort((a, b) => b.xP - a.xP),
    3: safeSquad.filter((p) => p.positionId === 3).sort((a, b) => b.xP - a.xP),
    4: safeSquad.filter((p) => p.positionId === 4).sort((a, b) => b.xP - a.xP),
  };

  const startingGk = byPos[1][0];
  const benchGk = byPos[1][1];

  /** @type {{ formation: string, starters: SquadPlayer[], bench: SquadPlayer[], captain: SquadPlayer | null, viceCaptain: SquadPlayer | null, totalXP: number, benchXP: number } | null} */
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

  // Graceful fallback if squad is incomplete/malformed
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

  const currentStarters = safeSquad.filter((p) => Boolean(p.pickPosition && p.pickPosition <= 11));
  const currentFormation =
    currentStarters.length === 11
      ? `${currentStarters.filter((p) => p.positionId === 2).length}-${currentStarters.filter((p) => p.positionId === 3).length}-${currentStarters.filter((p) => p.positionId === 4).length}`
      : null;

  const currentCap = currentStarters.find((p) => p.isCaptain);
  const currentTotalXP =
    currentStarters.length === 11
      ? Number((currentStarters.reduce((s, p) => s + p.xP, 0) + (currentCap?.xP || 0)).toFixed(2))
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
