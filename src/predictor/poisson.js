/**
 * Exact Poisson distribution utilities for FPL Expected Points modeling:
 * - Clean sheet probability: P(X = 0) = e^(-lambda)
 * - Goals conceded penalty (GKP/DEF): E[floor(X / 2)] for X >= 2
 * - Defensive contribution bonus (+2 pts): P(X >= threshold)
 */

/**
 * Poisson probability mass function P(X = k).
 * @param {number} lambda
 * @param {number} k
 * @returns {number}
 */
export function poissonPmf(lambda, k) {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  if (k < 0) return 0;
  let logFact = 0;
  for (let i = 2; i <= k; i++) logFact += Math.log(i);
  return Math.exp(k * Math.log(lambda) - lambda - logFact);
}

/**
 * Probability of keeping a clean sheet (0 goals conceded).
 * @param {number} lambdaAgainst
 * @returns {number}
 */
export function poissonCleanSheetProb(lambdaAgainst) {
  if (lambdaAgainst <= 0) return 1;
  return Math.exp(-lambdaAgainst);
}

/**
 * Expected FPL goals-conceded penalty (positive magnitude) for GKP/DEF:
 * -1 pt for 2-3 goals, -2 pts for 4-5 goals, -3 pts for 6-7 goals, etc.
 * @param {number} lambdaAgainst
 * @returns {number}
 */
export function poissonGoalsConcededPenalty(lambdaAgainst) {
  if (lambdaAgainst <= 0) return 0;
  let expectedPenalty = 0;
  for (let k = 2; k <= 12; k++) {
    expectedPenalty += Math.floor(k / 2) * poissonPmf(lambdaAgainst, k);
  }
  return expectedPenalty;
}

/**
 * Upper-tail probability P(X >= threshold) for a Poisson(lambda) variable.
 * Used for 2025/26+ FPL Defensive Contribution points (DEF >= 10, MID/FWD >= 12).
 * @param {number} lambda
 * @param {number} threshold
 * @returns {number}
 */
export function poissonTailProb(lambda, threshold) {
  if (threshold <= 0) return 1;
  if (lambda <= 0) return 0;

  let cdfBelow = 0;
  let term = Math.exp(-lambda);
  for (let k = 0; k < threshold; k++) {
    cdfBelow += term;
    term *= lambda / (k + 1);
  }
  return Math.max(0, Math.min(1, 1 - cdfBelow));
}
