import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { clearCache } from '../src/fplApi.js';
import {
  analyzeManagerTeam,
  comparePlayers,
  getCaptainPicks,
  getDifferentialPicks,
  getGameweekContext,
  getTopPredictions,
  parseDraftSquad,
  searchPlayerAnalysis,
} from '../src/service.js';
import {
  _configureStorePathForTests,
  setUserDraft,
  setUserTeam,
} from '../src/userStore.js';
import { createMockFetch } from './helpers/mockFplData.js';

function withMockEnv(opts, fn) {
  const origFetch = global.fetch;
  const origCookie = process.env.FPL_COOKIE;
  const origOwnerTg = process.env.FPL_OWNER_TELEGRAM_ID;
  const origOwnerTeam = process.env.FPL_OWNER_TEAM_ID;

  const { mockFetch, hitUrls } = createMockFetch(opts);
  global.fetch = mockFetch;
  clearCache();

  return Promise.resolve()
    .then(() => fn({ hitUrls }))
    .finally(() => {
      global.fetch = origFetch;
      clearCache();
      if (origCookie === undefined) delete process.env.FPL_COOKIE;
      else process.env.FPL_COOKIE = origCookie;
      if (origOwnerTg === undefined) delete process.env.FPL_OWNER_TELEGRAM_ID;
      else process.env.FPL_OWNER_TELEGRAM_ID = origOwnerTg;
      if (origOwnerTeam === undefined) delete process.env.FPL_OWNER_TEAM_ID;
      else process.env.FPL_OWNER_TEAM_ID = origOwnerTeam;
    });
}

test('getGameweekContext memoizes computed predictions and invalidates cleanly on clearCache', async () => {
  await withMockEnv({}, async () => {
    const ctx1 = await getGameweekContext();
    const ctx2 = await getGameweekContext();
    assert.strictEqual(ctx1, ctx2);
    assert.strictEqual(ctx1.predictions, ctx2.predictions);

    clearCache();
    const ctx3 = await getGameweekContext();
    assert.notStrictEqual(ctx1, ctx3);
  });
});

test('getTopPredictions, getCaptainPicks, getDifferentialPicks, and searchPlayerAnalysis work end-to-end', async () => {
  await withMockEnv({}, async () => {
    const topDef = await getTopPredictions('DEF', 5);
    assert.equal(topDef.position, 'DEF');
    assert.ok(topDef.players.every((p) => p.position === 'DEF' && p.playProb > 0));
    assert.equal(topDef.players.some((p) => p.webName === 'InjuredDef'), false);

    const caps = await getCaptainPicks();
    assert.equal(caps.mainPicks[0].webName, 'Haaland');
    assert.ok(caps.diffPicks.every((p) => p.ownership < 15));

    const diffs = await getDifferentialPicks(5);
    assert.ok(diffs.players.every((p) => p.ownership < 10));
    assert.ok(diffs.players.some((p) => p.webName === 'DiffMid'));

    const search = await searchPlayerAnalysis('Odegaard');
    assert.equal(search.matches[0].webName, 'Ødegaard');
  });
});

test('comparePlayers handles H2H, club disambiguation, missing players, and self-compare', async () => {
  await withMockEnv({}, async () => {
    const h2h = await comparePlayers('Haaland', 'Wirtz');
    assert.equal(h2h.error, false);
    assert.equal(h2h.a.webName, 'Haaland');
    assert.equal(h2h.b.webName, 'Wirtz');
    assert.equal(h2h.gwWinner.webName, 'Haaland');

    // Club disambiguation for shared surname "Silva"
    const silvas = await comparePlayers('Silva MCI', 'Silva FUL');
    assert.equal(silvas.error, false);
    assert.equal(silvas.a.teamShort, 'MCI');
    assert.equal(silvas.b.teamShort, 'FUL');

    // Self-compare rejected cleanly
    const self = await comparePlayers('Haaland', 'Haaland');
    assert.equal(self.error, true);
    assert.equal(self.samePlayer.webName, 'Haaland');

    // Missing player
    const missing = await comparePlayers('Haaland', 'NonExistent999');
    assert.equal(missing.error, true);
    assert.equal(missing.missingB, 'NonExistent999');
  });
});

test('parseDraftSquad validates 15 players with accents, club hints, optional bank, and rejects invalid drafts', async () => {
  await withMockEnv({}, async () => {
    const valid = await parseDraftSquad(
      "Verbruggen, Dubravka, Gabriel ARS, Muharemovic, De Cuyper, O'Shea, Bogle, Odegaard, Rogers, Wirtz, Barnes, Gross, Haaland, Calvert-Lewin, Kusi-Asare, bank: 2.5"
    );
    assert.equal(valid.ok, true);
    assert.equal(valid.players.length, 15);
    assert.equal(valid.bankTenths, 25);

    const invalid = await parseDraftSquad('Haaland, Haaland, UnknownGuy');
    assert.equal(invalid.ok, false);
    assert.deepEqual(invalid.notFound, ['UnknownGuy']);
    assert.deepEqual(invalid.duplicates, ['Haaland']);
    assert.equal(invalid.isValidComposition, false);
  });
});

test('analyzeManagerTeam supports lazy flags, draft override + auto-expire, and authorized live Wildcard sync', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fpl-svc-int-'));
  const tmpStore = path.join(tmpDir, 'users.json');

  try {
    _configureStorePathForTests(tmpStore);

    await withMockEnv({ targetGw: 17 }, async ({ hitUrls }) => {
      delete process.env.FPL_COOKIE;

      // 1) Lazy formation-only call skips /history/ and skips transfers & chips
      const lazyForm = await analyzeManagerTeam(100, {
        telegramUserId: 777,
        includeTransfers: false,
        includeChips: false,
      });
      assert.equal(lazyForm.source, 'public');
      assert.equal(lazyForm.picksGw, 16);
      assert.equal(lazyForm.transfers, null);
      assert.equal(lazyForm.chips, null);
      assert.equal(hitUrls.some((u) => u.includes('/history/')), false);

      // 2) Draft squad for GW17 overrides public GW16 picks & applies draft bank
      setUserTeam(777, 100, 'FDE');
      setUserDraft(777, {
        targetGw: 17,
        playerIds: [1, 2, 4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 18, 19, 20],
        bankTenths: 35,
      });
      const draftAnalysis = await analyzeManagerTeam(100, { telegramUserId: 777 });
      assert.equal(draftAnalysis.source, 'draft');
      assert.equal(draftAnalysis.bankTenths, 35);
      assert.ok(draftAnalysis.squadPlayers.some((p) => p.webName === 'Verbruggen'));

      // 3) Authorized owner with FPL_COOKIE gets live Wildcard squad (unlimited transfers, chips hold)
      process.env.FPL_COOKIE = 'pl_profile=owner';
      process.env.FPL_OWNER_TELEGRAM_ID = '777';
      process.env.FPL_OWNER_TEAM_ID = '100';
      const liveAnalysis = await analyzeManagerTeam(100, { telegramUserId: 777 });
      assert.equal(liveAnalysis.source, 'live');
      assert.equal(liveAnalysis.activeChip, 'wildcard');
      assert.equal(liveAnalysis.transfers.isUnlimitedTransfers, true);
      assert.equal(liveAnalysis.chips.bestChip, null);
    });
  } finally {
    _configureStorePathForTests(null);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
