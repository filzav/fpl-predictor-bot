import test from 'node:test';
import assert from 'node:assert/strict';
import {
  optimizeFormation,
  recommendChips,
  recommendTransfers,
} from '../src/optimizer.js';
import { findPlayersByQuery, normalizeName } from '../src/predictor.js';

function makePlayer(overrides) {
  return {
    id: 1,
    webName: 'Player',
    teamId: 1,
    teamShort: 'ARS',
    positionId: 3,
    position: 'MID',
    priceTenths: 70,
    price: '£7.0m',
    ownership: 15,
    form: 5.0,
    minutes: 900,
    playProb: 1.0,
    nailedness: 0.9,
    status: 'a',
    statusEmoji: '🟢',
    statusLabel: 'Fit',
    fixturesLabel: 'SOU(H)',
    fixturesCount: 1,
    isDGW: false,
    isBGW: false,
    avgFdr: 2,
    avgFdrNext3: 2.5,
    xP: 5.0,
    xP3: 15.0,
    ...overrides,
  };
}

function buildMockSquad() {
  return [
    // 2 GKP
    makePlayer({ id: 1, webName: 'Raya', positionId: 1, position: 'GKP', teamId: 1, xP: 4.8, xP3: 14.0, pickPosition: 1 }),
    makePlayer({ id: 2, webName: 'Flekken', positionId: 1, position: 'GKP', teamId: 2, xP: 3.1, xP3: 9.0, pickPosition: 12 }),
    // 5 DEF
    makePlayer({ id: 3, webName: 'Gabriel', positionId: 2, position: 'DEF', teamId: 1, xP: 5.5, xP3: 16.0, pickPosition: 2 }),
    makePlayer({ id: 4, webName: 'Trent', positionId: 2, position: 'DEF', teamId: 3, xP: 5.2, xP3: 15.5, pickPosition: 3 }),
    makePlayer({ id: 5, webName: 'Gvardiol', positionId: 2, position: 'DEF', teamId: 4, xP: 4.9, xP3: 14.0, pickPosition: 4 }),
    makePlayer({ id: 6, webName: 'Ait-Nouri', positionId: 2, position: 'DEF', teamId: 5, xP: 2.0, xP3: 6.0, pickPosition: 5 }),
    makePlayer({ id: 7, webName: 'Greaves', positionId: 2, position: 'DEF', teamId: 6, xP: 1.5, xP3: 4.5, pickPosition: 13 }),
    // 5 MID
    makePlayer({ id: 8, webName: 'Salah', positionId: 3, position: 'MID', teamId: 3, priceTenths: 130, xP: 8.8, xP3: 24.0, pickPosition: 6, isCaptain: true }),
    makePlayer({ id: 9, webName: 'Palmer', positionId: 3, position: 'MID', teamId: 7, priceTenths: 110, xP: 7.4, xP3: 21.0, pickPosition: 7 }),
    makePlayer({ id: 10, webName: 'Saka', positionId: 3, position: 'MID', teamId: 1, priceTenths: 100, xP: 7.0, xP3: 20.0, pickPosition: 8 }),
    makePlayer({ id: 11, webName: 'Mbeumo', positionId: 3, position: 'MID', teamId: 2, priceTenths: 75, xP: 6.1, xP3: 17.5, pickPosition: 9 }),
    makePlayer({ id: 12, webName: 'Rogers', positionId: 3, position: 'MID', teamId: 8, priceTenths: 55, xP: 5.4, xP3: 15.0, pickPosition: 14 }),
    // 3 FWD
    makePlayer({ id: 13, webName: 'Haaland', positionId: 4, position: 'FWD', teamId: 4, priceTenths: 150, xP: 8.2, xP3: 23.0, pickPosition: 10 }),
    makePlayer({ id: 14, webName: 'Isak', positionId: 4, position: 'FWD', teamId: 9, priceTenths: 85, xP: 6.5, xP3: 18.5, pickPosition: 11 }),
    makePlayer({ id: 15, webName: 'InjuredFwd', positionId: 4, position: 'FWD', teamId: 10, priceTenths: 75, xP: 0, xP3: 0, playProb: 0, status: 'i', statusLabel: 'Cedera', pickPosition: 15 }),
  ];
}

test('optimizeFormation selects best legal formation and swaps weak starter to bench', () => {
  const squad = buildMockSquad();
  const result = optimizeFormation(squad);

  // Current lineup is 4-4-2 (Ait-Nouri 2.0 xP in XI, Rogers 5.4 xP on bench)
  // Optimal should be 3-5-2 (bring Rogers in, bench Ait-Nouri)
  assert.equal(result.currentFormation, '4-4-2');
  assert.equal(result.formation, '3-5-2');
  assert.equal(result.formationChanged, true);
  assert.equal(result.captain.webName, 'Salah');
  assert.equal(result.viceCaptain.webName, 'Haaland');
  assert.equal(result.moveIn.some((p) => p.webName === 'Rogers'), true);
  assert.equal(result.moveOut.some((p) => p.webName === 'Ait-Nouri'), true);
  assert.ok(result.xpGainVsCurrent > 3.0);
});

test('recommendTransfers prioritizes injured player and respects club limit & budget', () => {
  const squad = buildMockSquad();
  const allPlayers = [
    ...squad,
    // Arsenal FWD (already 3 Arsenal players in squad: Raya, Gabriel, Saka -> must be blocked!)
    makePlayer({ id: 100, webName: 'Havertz', positionId: 4, position: 'FWD', teamId: 1, teamShort: 'ARS', priceTenths: 80, xP: 7.5, xP3: 22.0 }),
    // Valid replacement within budget (75 + 10 bank = 85)
    makePlayer({ id: 101, webName: 'Watkins', positionId: 4, position: 'FWD', teamId: 8, teamShort: 'AVL', priceTenths: 85, xP: 6.8, xP3: 19.5 }),
    // Too expensive (90 > 85)
    makePlayer({ id: 102, webName: 'ExpensiveFwd', positionId: 4, position: 'FWD', teamId: 11, teamShort: 'TOT', priceTenths: 90, xP: 8.0, xP3: 24.0 }),
  ];

  const transfers = recommendTransfers(squad, allPlayers, {
    bankTenths: 10,
    freeTransfers: 1,
  });

  assert.ok(transfers.topSingleMoves.length >= 1);
  const best = transfers.topSingleMoves[0];
  assert.equal(best.out.webName, 'InjuredFwd');
  assert.equal(best.in.webName, 'Watkins'); // Havertz blocked by 3-club rule, ExpensiveFwd over budget
  assert.equal(best.remainingBankTenths, 0);
});

test('recommendChips recommends Triple Captain for DGW captain and respects used chips', () => {
  const squad = buildMockSquad();
  // Give Salah a Double Gameweek
  squad[7].isDGW = true;
  squad[7].fixturesCount = 2;
  squad[7].fixturesLabel = 'SOU(H), EVE(A)';
  squad[7].xP = 14.2;

  const opt = optimizeFormation(squad);
  const transfers = recommendTransfers(squad, squad, { bankTenths: 0, freeTransfers: 1 });

  const chipsAvailable = recommendChips(squad, opt, transfers, { chips: [] }, 24);
  assert.equal(chipsAvailable.bestChip?.key, '3xc');

  // If 3xc already used, should not recommend it
  const chipsUsed = recommendChips(
    squad,
    opt,
    transfers,
    { chips: [{ name: '3xc', event: 10 }] },
    24
  );
  assert.notEqual(chipsUsed.bestChip?.key, '3xc');
});

test('normalizeName and findPlayersByQuery match accented names like Odegaard, Gross, Muharemovic', () => {
  assert.equal(normalizeName('Ødegaard'), 'odegaard');
  assert.equal(normalizeName('Groß'), 'gross');
  assert.equal(normalizeName('Muharemović'), 'muharemovic');

  const pool = [
    makePlayer({ id: 1, webName: 'Ødegaard', fullName: 'Martin Ødegaard', teamShort: 'ARS' }),
    makePlayer({ id: 2, webName: 'Groß', fullName: 'Pascal Groß', teamShort: 'BHA' }),
    makePlayer({ id: 3, webName: 'Muharemović', fullName: 'Tarik Muharemović', teamShort: 'LEE' }),
  ];

  assert.equal(findPlayersByQuery(pool, 'Odegaard')[0]?.id, 1);
  assert.equal(findPlayersByQuery(pool, 'Gross')[0]?.id, 2);
  assert.equal(findPlayersByQuery(pool, 'muharemovic')[0]?.id, 3);
});
