import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearCache,
  getBootstrapData,
  getLatestManagerSquad,
  getManagerEntry,
  getMyTeamLive,
  isLiveCookieAuthorized,
  resolveGameweeks,
} from '../src/fplApi.js';

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
  };
}

function withMockFetch(handler, fn) {
  const originalFetch = global.fetch;
  global.fetch = handler;
  clearCache();
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      global.fetch = originalFetch;
      clearCache();
    });
}

test('resolveGameweeks resolves mid-season, GW1 pre-season, GW38 finished, and empty events', () => {
  // Mid-season
  const mid = resolveGameweeks([
    { id: 16, finished: true, is_current: true, is_next: false },
    { id: 17, finished: false, is_current: false, is_next: true },
  ]);
  assert.equal(mid.targetGw, 17);
  assert.equal(mid.picksGw, 16);
  assert.equal(mid.isSeasonOver, false);

  // Pre-season GW1
  const pre = resolveGameweeks([
    { id: 1, finished: false, is_current: false, is_next: true },
    { id: 2, finished: false, is_current: false, is_next: false },
  ]);
  assert.equal(pre.targetGw, 1);
  assert.equal(pre.picksGw, 1);
  assert.equal(pre.isSeasonOver, false);

  // End of season (GW38 finished, no is_next)
  const over = resolveGameweeks([
    { id: 37, finished: true, is_current: false, is_next: false },
    { id: 38, finished: true, is_current: true, is_next: false },
  ]);
  assert.equal(over.targetGw, 38);
  assert.equal(over.picksGw, 38);
  assert.equal(over.isSeasonOver, true);

  // Empty array safety
  const empty = resolveGameweeks([]);
  assert.equal(empty.targetGw, 1);
  assert.equal(empty.isSeasonOver, false);
});

test('fetchJson caches responses, deduplicates concurrent in-flight requests, and clears via clearCache', async () => {
  let calls = 0;
  await withMockFetch(
    async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 15));
      return jsonResponse({ events: [], teams: [], elements: [] });
    },
    async () => {
      // 3 concurrent cold requests should share 1 single network call (anti cache-stampede)
      const [r1, r2, r3] = await Promise.all([
        getBootstrapData(),
        getBootstrapData(),
        getBootstrapData(),
      ]);
      assert.equal(calls, 1);
      assert.strictEqual(r1, r2);
      assert.strictEqual(r2, r3);

      // Subsequent call hits cache
      await getBootstrapData();
      assert.equal(calls, 1);

      // clearCache forces fresh fetch
      clearCache();
      await getBootstrapData();
      assert.equal(calls, 2);
    }
  );
});

test('fetchJson propagates HTTP status errors cleanly', async () => {
  await withMockFetch(
    async () => jsonResponse({ detail: 'Not found' }, 404),
    async () => {
      await assert.rejects(
        () => getManagerEntry(99999999),
        (err) => err.status === 404 && /404/.test(err.message)
      );
    }
  );
});

test('getMyTeamLive respects allowLiveCookie, caches 200 responses, and returns null on 401/403', async () => {
  let calls = 0;
  await withMockFetch(
    async (url, opts) => {
      calls++;
      if (opts.headers.Cookie === 'valid=1') {
        return jsonResponse({ picks: Array(15).fill({ element: 1 }), transfers: { bank: 20 } });
      }
      return jsonResponse({}, 403);
    },
    async () => {
      // Disabled cookie -> never fetches
      const denied = await getMyTeamLive(123, { cookie: 'valid=1', allowLiveCookie: false });
      assert.equal(denied, null);
      assert.equal(calls, 0);

      // Unauthorized 403 -> returns null
      const unauth = await getMyTeamLive(123, { cookie: 'expired=1', allowLiveCookie: true });
      assert.equal(unauth, null);
      assert.equal(calls, 1);

      // Authorized 200 -> cached across repeated calls
      const ok1 = await getMyTeamLive(123, { cookie: 'valid=1', allowLiveCookie: true });
      const ok2 = await getMyTeamLive(123, { cookie: 'valid=1', allowLiveCookie: true });
      assert.equal(ok1.transfers.bank, 20);
      assert.strictEqual(ok1, ok2);
      assert.equal(calls, 2);
    }
  );
});

test('getLatestManagerSquad uses live my-team when authorized, falls back to public picks (with 404 step-back), and skips history when includeHistory=false', async () => {
  const events = [
    { id: 16, finished: true, is_current: true, is_next: false },
    { id: 17, finished: false, is_current: false, is_next: true },
  ];

  const origCookie = process.env.FPL_COOKIE;
  const origOwnerTg = process.env.FPL_OWNER_TELEGRAM_ID;
  const origOwnerTeam = process.env.FPL_OWNER_TEAM_ID;

  try {
    process.env.FPL_COOKIE = 'pl_profile=test';
    process.env.FPL_OWNER_TELEGRAM_ID = '777';
    process.env.FPL_OWNER_TEAM_ID = '100';

    const hitUrls = [];
    await withMockFetch(
      async (url) => {
        hitUrls.push(url);
        if (url.endsWith('/entry/100/')) {
          return jsonResponse({ id: 100, name: 'FDE', current_event: 16, last_deadline_bank: 5 });
        }
        if (url.endsWith('/entry/100/history/')) {
          return jsonResponse({ chips: [{ name: 'bboost', event: 1 }], current: [] });
        }
        if (url.endsWith('/my-team/100/')) {
          return jsonResponse({
            picks: Array.from({ length: 15 }, (_, i) => ({
              element: i + 1,
              position: i + 1,
              multiplier: i === 0 ? 2 : 1,
              is_captain: i === 0,
              is_vice_captain: i === 1,
            })),
            transfers: { bank: 15, limit: null, value: 1010 },
            chips: [{ name: 'wildcard', status_for_entry: 'active' }],
          });
        }
        // Public fallback test for Team 200 where GW16 returns 404 and GW15 returns 200
        if (url.endsWith('/entry/200/')) {
          return jsonResponse({ id: 200, name: 'PublicFC', current_event: 16, last_deadline_bank: 10 });
        }
        if (url.endsWith('/entry/200/event/16/picks/')) {
          return jsonResponse({}, 404);
        }
        if (url.endsWith('/entry/200/event/15/picks/')) {
          return jsonResponse({
            picks: Array.from({ length: 15 }, (_, i) => ({ element: i + 1, position: i + 1 })),
            entry_history: { bank: 10 },
          });
        }
        return jsonResponse({}, 404);
      },
      async () => {
        // 1) Authorized owner gets live my-team with active wildcard
        const liveRes = await getLatestManagerSquad(100, events, {
          telegramUserId: 777,
          includeHistory: true,
        });
        assert.equal(liveRes.source, 'live');
        assert.equal(liveRes.picksGw, 17);
        assert.equal(liveRes.picksData.active_chip, 'wildcard');
        assert.equal(liveRes.picksData.entry_history.bank, 15);

        // 2) Non-owner requesting Team 200 with includeHistory=false skips /history/ and /my-team/ and steps back from GW16->GW15
        hitUrls.length = 0;
        const pubRes = await getLatestManagerSquad(200, events, {
          telegramUserId: 999,
          includeHistory: false,
        });
        assert.equal(pubRes.source, 'public');
        assert.equal(pubRes.picksGw, 15);
        assert.equal(hitUrls.some((u) => u.includes('/history/')), false);
        assert.equal(hitUrls.some((u) => u.includes('/my-team/')), false);
      }
    );
  } finally {
    if (origCookie === undefined) delete process.env.FPL_COOKIE;
    else process.env.FPL_COOKIE = origCookie;
    if (origOwnerTg === undefined) delete process.env.FPL_OWNER_TELEGRAM_ID;
    else process.env.FPL_OWNER_TELEGRAM_ID = origOwnerTg;
    if (origOwnerTeam === undefined) delete process.env.FPL_OWNER_TEAM_ID;
    else process.env.FPL_OWNER_TEAM_ID = origOwnerTeam;
  }
});

test('isLiveCookieAuthorized checks env guards properly', () => {
  const origCookie = process.env.FPL_COOKIE;
  const origTg = process.env.FPL_OWNER_TELEGRAM_ID;
  const origTeam = process.env.FPL_OWNER_TEAM_ID;
  try {
    delete process.env.FPL_COOKIE;
    assert.equal(isLiveCookieAuthorized({ telegramUserId: 1, teamId: 1 }), false);

    process.env.FPL_COOKIE = 'session=abc';
    process.env.FPL_OWNER_TELEGRAM_ID = '500';
    delete process.env.FPL_OWNER_TEAM_ID;
    assert.equal(isLiveCookieAuthorized({ telegramUserId: 500, teamId: 999 }), true);
    assert.equal(isLiveCookieAuthorized({ telegramUserId: 501, teamId: 999 }), false);
  } finally {
    if (origCookie === undefined) delete process.env.FPL_COOKIE;
    else process.env.FPL_COOKIE = origCookie;
    if (origTg === undefined) delete process.env.FPL_OWNER_TELEGRAM_ID;
    else process.env.FPL_OWNER_TELEGRAM_ID = origTg;
    if (origTeam === undefined) delete process.env.FPL_OWNER_TEAM_ID;
    else process.env.FPL_OWNER_TEAM_ID = origTeam;
  }
});
