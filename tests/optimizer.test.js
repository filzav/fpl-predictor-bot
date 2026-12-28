import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  optimizeFormation,
  recommendChips,
  recommendTransfers,
} from '../src/optimizer.js';
import { findPlayersByQuery, normalizeName } from '../src/predictor.js';
import { isLiveCookieAuthorized } from '../src/fplApi.js';
import {
  _configureStorePathForTests,
  getUserDraft,
  getUserTeam,
  setUserDraft,
  setUserTeam,
} from '../src/userStore.js';

function makePlayer(overrides) {
  return {
    id: 1,
    webName: 'Player',
    fullName: 'Test Player',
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
    makePlayer({ id: 1, webName: 'Raya', positionId: 1, position: 'GKP', teamId: 1, priceTenths: 55, xP: 4.8, xP3: 14.0, pickPosition: 1 }),
    makePlayer({ id: 2, webName: 'Flekken', positionId: 1, position: 'GKP', teamId: 2, priceTenths: 40, xP: 1.0, xP3: 3.0, pickPosition: 12 }),
    // 5 DEF
    makePlayer({ id: 3, webName: 'Gabriel', positionId: 2, position: 'DEF', teamId: 1, priceTenths: 60, xP: 5.5, xP3: 16.0, pickPosition: 2 }),
    makePlayer({ id: 4, webName: 'Trent', positionId: 2, position: 'DEF', teamId: 3, priceTenths: 70, xP: 5.2, xP3: 15.5, pickPosition: 3 }),
    makePlayer({ id: 5, webName: 'Gvardiol', positionId: 2, position: 'DEF', teamId: 4, priceTenths: 60, xP: 4.9, xP3: 14.0, pickPosition: 4 }),
    makePlayer({ id: 6, webName: 'Ait-Nouri', positionId: 2, position: 'DEF', teamId: 5, priceTenths: 45, xP: 2.0, xP3: 6.0, pickPosition: 5 }),
    makePlayer({ id: 7, webName: 'Greaves', positionId: 2, position: 'DEF', teamId: 6, priceTenths: 40, xP: 1.5, xP3: 4.5, pickPosition: 13 }),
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

  assert.equal(result.currentFormation, '4-4-2');
  assert.equal(result.formation, '3-5-2');
  assert.equal(result.formationChanged, true);
  assert.equal(result.captain.webName, 'Salah');
  assert.equal(result.viceCaptain.webName, 'Haaland');
  assert.equal(result.moveIn.some((p) => p.webName === 'Rogers'), true);
  assert.equal(result.moveOut.some((p) => p.webName === 'Ait-Nouri'), true);
  assert.ok(result.xpGainVsCurrent > 3.0);
});

test('optimizeFormation handles incomplete/malformed squads without crashing', () => {
  const partialSquad = [
    makePlayer({ id: 1, webName: 'Salah', positionId: 3, position: 'MID', xP: 8.0 }),
    makePlayer({ id: 2, webName: 'Haaland', positionId: 4, position: 'FWD', xP: 7.5 }),
  ];
  const result = optimizeFormation(partialSquad);
  assert.equal(result.starters.length, 2);
  assert.equal(result.captain.webName, 'Salah');
  assert.equal(result.viceCaptain.webName, 'Haaland');

  const emptyResult = optimizeFormation([]);
  assert.equal(emptyResult.starters.length, 0);
  assert.equal(emptyResult.captain, null);
});

test('recommendTransfers prioritizes injured player, respects club limit & budget, and uses consistent bench baselineXP1', () => {
  const squad = buildMockSquad();
  const allPlayers = [
    ...squad,
    // Arsenal FWD (already 3 Arsenal players in squad: Raya, Gabriel, Saka -> must be blocked!)
    makePlayer({ id: 100, webName: 'Havertz', positionId: 4, position: 'FWD', teamId: 1, teamShort: 'ARS', priceTenths: 80, xP: 7.5, xP3: 22.0 }),
    // Valid replacement within budget (75 + 10 bank = 85)
    makePlayer({ id: 101, webName: 'Watkins', positionId: 4, position: 'FWD', teamId: 8, teamShort: 'AVL', priceTenths: 85, xP: 6.8, xP3: 19.5 }),
    // Too expensive (90 > 85)
    makePlayer({ id: 102, webName: 'ExpensiveFwd', positionId: 4, position: 'FWD', teamId: 11, teamShort: 'TOT', priceTenths: 90, xP: 8.0, xP3: 24.0 }),
    // GK upgrade candidate to verify bench GK baselineXP1 compares against Raya (4.8), not Flekken (1.0)
    makePlayer({ id: 103, webName: 'Verbruggen', positionId: 1, position: 'GKP', teamId: 12, teamShort: 'BHA', priceTenths: 50, xP: 5.8, xP3: 18.0 }),
  ];

  const transfers = recommendTransfers(squad, allPlayers, {
    bankTenths: 10,
    freeTransfers: 1,
  });

  assert.ok(transfers.topSingleMoves.length >= 1);
  const best = transfers.topSingleMoves[0];
  assert.equal(best.out.webName, 'InjuredFwd');
  assert.equal(best.in.webName, 'Watkins');
  assert.equal(best.remainingBankTenths, 0);

  const benchGkMove = transfers.topSingleMoves.find((m) => m.out.webName === 'Flekken');
  if (benchGkMove) {
    // 5.8 - 4.8 (Raya) = +1.0, NOT 5.8 - 1.0 = +4.8
    assert.equal(benchGkMove.deltaXP1, 1.0);
  }
});

test('recommendTransfers sets hitCost = 0 on Wildcard and finds downgrade + upgrade double moves', () => {
  const squad = buildMockSquad();
  // Make Saka expensive & struggling, and make a premium FWD available only if Saka is downgraded
  squad[9].xP = 2.0;
  squad[9].xP3 = 6.0;
  squad[9].priceTenths = 100;

  const allPlayers = [
    ...squad,
    // Cheap nailed MID enabler (£5.5m -> frees £4.5m from Saka!)
    makePlayer({ id: 201, webName: 'EnablerMid', positionId: 3, position: 'MID', teamId: 12, teamShort: 'BHA', priceTenths: 55, xP: 5.0, xP3: 15.0, nailedness: 0.9 }),
    // Super premium FWD (£11.5m — unaffordable for InjuredFwd £7.5m + £0 bank alone, needs Saka downgrade!)
    makePlayer({ id: 202, webName: 'SuperFwd', positionId: 4, position: 'FWD', teamId: 13, teamShort: 'LIV', priceTenths: 115, xP: 9.0, xP3: 27.0 }),
  ];

  const wcTransfers = recommendTransfers(squad, allPlayers, {
    bankTenths: 0,
    freeTransfers: 1,
    activeChip: 'wildcard',
  });

  assert.equal(wcTransfers.isUnlimitedTransfers, true);
  assert.ok(wcTransfers.bestDoubleMove);
  assert.equal(wcTransfers.bestDoubleMove.hitCost, 0);
  const inNames = wcTransfers.bestDoubleMove.moves.map((m) => m.in.webName);
  assert.ok(inNames.includes('EnablerMid'));
  assert.ok(inNames.includes('SuperFwd'));
});

test('recommendChips recommends Triple Captain for DGW, respects used chips and activeChip', () => {
  const squad = buildMockSquad();
  squad[7].isDGW = true;
  squad[7].fixturesCount = 2;
  squad[7].fixturesLabel = 'SOU(H), EVE(A)';
  squad[7].xP = 14.2;

  const opt = optimizeFormation(squad);
  const transfers = recommendTransfers(squad, squad, { bankTenths: 0, freeTransfers: 1 });

  const chipsAvailable = recommendChips(squad, opt, transfers, { chips: [] }, 24);
  assert.equal(chipsAvailable.bestChip?.key, '3xc');

  const chipsUsed = recommendChips(
    squad,
    opt,
    transfers,
    { chips: [{ name: '3xc', event: 10 }] },
    24
  );
  assert.notEqual(chipsUsed.bestChip?.key, '3xc');

  // If Wildcard is currently active, must NOT recommend playing TC in the same GW
  const chipsWithActiveWc = recommendChips(
    squad,
    opt,
    transfers,
    { chips: [] },
    24,
    { activeChip: 'wildcard' }
  );
  assert.equal(chipsWithActiveWc.bestChip, null);
  assert.equal(chipsWithActiveWc.chips.find((c) => c.key === 'wildcard')?.activeNow, true);
  assert.equal(chipsWithActiveWc.chips.find((c) => c.key === '3xc')?.recommended, false);
});

test('normalizeName and findPlayersByQuery match accented names and club hints', () => {
  assert.equal(normalizeName('Ødegaard'), 'odegaard');
  assert.equal(normalizeName('Groß'), 'gross');
  assert.equal(normalizeName('Muharemović'), 'muharemovic');

  const pool = [
    makePlayer({ id: 1, webName: 'Ødegaard', fullName: 'Martin Ødegaard', teamShort: 'ARS' }),
    makePlayer({ id: 2, webName: 'Groß', fullName: 'Pascal Groß', teamShort: 'BHA' }),
    makePlayer({ id: 3, webName: 'Muharemović', fullName: 'Tarik Muharemović', teamShort: 'LEE' }),
    makePlayer({ id: 4, webName: 'Silva', fullName: 'Bernardo Silva', teamShort: 'MCI', xP: 6.0 }),
    makePlayer({ id: 5, webName: 'Silva', fullName: 'Antonee Silva', teamShort: 'FUL', xP: 4.0 }),
  ];

  assert.equal(findPlayersByQuery(pool, 'Odegaard')[0]?.id, 1);
  assert.equal(findPlayersByQuery(pool, 'Gross')[0]?.id, 2);
  assert.equal(findPlayersByQuery(pool, 'muharemovic')[0]?.id, 3);
  assert.equal(findPlayersByQuery(pool, 'Silva FUL')[0]?.id, 5);
  assert.equal(findPlayersByQuery(pool, 'Silva (FUL)')[0]?.id, 5);
  assert.equal(findPlayersByQuery(pool, 'Silva MCI')[0]?.id, 4);
});

test('isLiveCookieAuthorized restricts FPL_COOKIE to configured owner Telegram ID and Team ID', () => {
  const origCookie = process.env.FPL_COOKIE;
  const origTg = process.env.FPL_OWNER_TELEGRAM_ID;
  const origTeam = process.env.FPL_OWNER_TEAM_ID;

  try {
    process.env.FPL_COOKIE = 'pl_profile=abc';
    process.env.FPL_OWNER_TELEGRAM_ID = '999';
    process.env.FPL_OWNER_TEAM_ID = '12345';

    assert.equal(isLiveCookieAuthorized({ telegramUserId: 999, teamId: 12345 }), true);
    assert.equal(isLiveCookieAuthorized({ telegramUserId: 111, teamId: 12345 }), false);
    assert.equal(isLiveCookieAuthorized({ telegramUserId: 999, teamId: 54321 }), false);
  } finally {
    if (origCookie === undefined) delete process.env.FPL_COOKIE;
    else process.env.FPL_COOKIE = origCookie;
    if (origTg === undefined) delete process.env.FPL_OWNER_TELEGRAM_ID;
    else process.env.FPL_OWNER_TELEGRAM_ID = origTg;
    if (origTeam === undefined) delete process.env.FPL_OWNER_TEAM_ID;
    else process.env.FPL_OWNER_TEAM_ID = origTeam;
  }
});

test('userStore atomic write, draft auto-expire, and draft reset on team switch', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fpl-bot-test-'));
  const tmpStore = path.join(tmpDir, 'users.json');

  try {
    _configureStorePathForTests(tmpStore);

    setUserTeam(42, 1001, 'Team A');
    setUserDraft(42, { targetGw: 17, playerIds: [1, 2, 3], bankTenths: 15 });
    assert.equal(getUserDraft(42, 17)?.bankTenths, 15);

    // Advancing past targetGw auto-expires draft
    assert.equal(getUserDraft(42, 18), null);
    assert.equal(getUserTeam(42)?.draft, undefined);

    // Switching teamId automatically clears draft from previous team
    setUserDraft(42, { targetGw: 18, playerIds: [4, 5, 6] });
    setUserTeam(42, 2002, 'Team B');
    assert.equal(getUserTeam(42)?.teamId, 2002);
    assert.equal(getUserTeam(42)?.draft, undefined);

    // Reload from disk verifies atomic persistence
    _configureStorePathForTests(tmpStore);
    assert.equal(getUserTeam(42)?.teamId, 2002);
  } finally {
    _configureStorePathForTests(null);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
