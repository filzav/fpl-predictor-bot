const BASE_URL = 'https://fantasy.premierleague.com/api';
const FETCH_TIMEOUT_MS = Number(process.env.FPL_FETCH_TIMEOUT_MS || 10_000);
const MAX_CACHE_ENTRIES = 200;
const LIVE_TEAM_TTL_MS = 60 * 1000;

const DEFAULT_HEADERS = {
  'User-Agent': 'FPL-Predictor-Bot/1.0 (+https://github.com/fpl-predictor-bot)',
  Accept: 'application/json',
};

const cache = new Map();
const inFlight = new Map();
let cacheEpoch = 0;

function getCacheTtlMs() {
  const mins = Number(process.env.FPL_CACHE_TTL_MINUTES || 15);
  return (Number.isFinite(mins) && mins > 0 ? mins : 15) * 60 * 1000;
}

function pruneCache(now) {
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) {
      cache.delete(key);
    }
  }
  while (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

async function fetchJson(path, ttlMs = getCacheTtlMs()) {
  const now = Date.now();
  const cached = cache.get(path);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  if (inFlight.has(path)) {
    return inFlight.get(path);
  }

  const requestPromise = (async () => {
    const url = `${BASE_URL}${path}`;
    const response = await fetch(url, {
      headers: DEFAULT_HEADERS,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (!response.ok) {
      /** @type {Error & { status?: number }} */
      const err = new Error(`FPL API error ${response.status} on ${path}`);
      err.status = response.status;
      throw err;
    }

    const data = await response.json();
    if (ttlMs > 0) {
      const writeNow = Date.now();
      pruneCache(writeNow);
      cache.set(path, { data, expiresAt: writeNow + ttlMs });
    }
    return data;
  })().finally(() => {
    inFlight.delete(path);
  });

  inFlight.set(path, requestPromise);
  return requestPromise;
}

export function clearCache() {
  cache.clear();
  cacheEpoch++;
}

export function getCacheEpoch() {
  return cacheEpoch;
}

export async function getBootstrapData() {
  return fetchJson('/bootstrap-static/');
}

export async function getFixtures() {
  return fetchJson('/fixtures/');
}

export async function getManagerEntry(teamId) {
  return fetchJson(`/entry/${teamId}/`, 2 * 60 * 1000);
}

export async function getManagerHistory(teamId) {
  return fetchJson(`/entry/${teamId}/history/`, 2 * 60 * 1000);
}

export async function getManagerPicks(teamId, eventId) {
  return fetchJson(`/entry/${teamId}/event/${eventId}/picks/`, 2 * 60 * 1000);
}

/**
 * Determine if the caller is authorized to use the server's FPL_COOKIE.
 * Prevents leaking the owner's private pre-deadline squad/transfers to other Telegram users.
 * @param {{ telegramUserId?: number | string | null, teamId?: number | string | null }} [params]
 * @returns {boolean}
 */
export function isLiveCookieAuthorized({ telegramUserId = null, teamId = null } = {}) {
  const cookie = process.env.FPL_COOKIE;
  if (!cookie || !cookie.trim()) return false;

  const ownerTgId = (process.env.FPL_OWNER_TELEGRAM_ID || '').trim();
  const ownerTeamId = (process.env.FPL_OWNER_TEAM_ID || '').trim();

  if (ownerTgId && String(telegramUserId ?? '') !== ownerTgId) {
    return false;
  }
  if (ownerTeamId && String(teamId ?? '') !== ownerTeamId) {
    return false;
  }
  return true;
}

/**
 * Optional authenticated endpoint: returns live upcoming GW squad (including pending transfers & Wildcard).
 * Requires FPL_COOKIE in environment (e.g. "pl_profile=...; sessionid=...").
 * Cached for 60s with in-flight deduplication and timeout protection.
 */
export async function getMyTeamLive(teamId, { cookie = process.env.FPL_COOKIE, allowLiveCookie = true } = {}) {
  if (!allowLiveCookie || !cookie || !cookie.trim()) return null;

  const cacheKey = `live:/my-team/${teamId}/`;
  const now = Date.now();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  if (inFlight.has(cacheKey)) {
    return inFlight.get(cacheKey);
  }

  const requestPromise = (async () => {
    const url = `${BASE_URL}/my-team/${teamId}/`;
    const response = await fetch(url, {
      headers: {
        ...DEFAULT_HEADERS,
        Cookie: cookie.trim(),
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (response.status === 401 || response.status === 403 || response.status === 404) {
      return null;
    }
    if (!response.ok) {
      return null;
    }

    const data = await response.json();
    const writeNow = Date.now();
    pruneCache(writeNow);
    cache.set(cacheKey, { data, expiresAt: writeNow + LIVE_TEAM_TTL_MS });
    return data;
  })().finally(() => {
    inFlight.delete(cacheKey);
  });

  inFlight.set(cacheKey, requestPromise);
  return requestPromise;
}

/**
 * Determine:
 * - targetGw: the upcoming GW we want to predict & optimize for
 * - picksGw: the most recent GW with available picks (current or last finished)
 */
export function resolveGameweeks(events) {
  if (!Array.isArray(events) || events.length === 0) {
    return {
      targetGw: 1,
      targetEvent: null,
      picksGw: 1,
      picksEvent: null,
      isSeasonOver: false,
    };
  }

  const nextEvent = events.find((e) => e.is_next);
  const currentEvent = events.find((e) => e.is_current);
  const finishedEvents = events.filter((e) => e.finished);
  const lastFinished = finishedEvents[finishedEvents.length - 1];

  const targetEvent = nextEvent || currentEvent || lastFinished || events[0];
  const picksEvent = currentEvent || lastFinished || events[0];

  return {
    targetGw: targetEvent?.id ?? 1,
    targetEvent,
    picksGw: picksEvent?.id ?? 1,
    picksEvent,
    isSeasonOver: !nextEvent && Boolean(currentEvent?.finished || lastFinished?.id === 38),
  };
}

/**
 * Fetch manager's latest squad picks, falling back to earlier GWs if needed.
 * @param {number} teamId
 * @param {any[]} events
 * @param {{ telegramUserId?: number | string | null, includeHistory?: boolean }} [options]
 */
export async function getLatestManagerSquad(
  teamId,
  events,
  { telegramUserId = null, includeHistory = true } = {}
) {
  const { picksGw, targetGw, targetEvent } = resolveGameweeks(events);
  const allowLiveCookie = isLiveCookieAuthorized({ telegramUserId, teamId });

  const [entry, history, liveMyTeam] = await Promise.all([
    getManagerEntry(teamId),
    includeHistory ? getManagerHistory(teamId) : Promise.resolve({ chips: [], current: [] }),
    allowLiveCookie ? getMyTeamLive(teamId, { allowLiveCookie: true }).catch(() => null) : Promise.resolve(null),
  ]);

  if (liveMyTeam && Array.isArray(liveMyTeam.picks) && liveMyTeam.picks.length === 15) {
    return {
      entry,
      history,
      picksData: {
        picks: liveMyTeam.picks,
        entry_history: {
          bank: liveMyTeam.transfers?.bank ?? entry.last_deadline_bank ?? 0,
          value: liveMyTeam.transfers?.value ?? entry.last_deadline_value ?? 1000,
        },
        active_chip: liveMyTeam.chips?.find((c) => c.status_for_entry === 'active')?.name || null,
      },
      liveTransfers: liveMyTeam.transfers || null,
      picksGw: targetGw,
      source: /** @type {'live'} */ ('live'),
      targetGw,
      targetEvent,
    };
  }

  let picksData = null;
  let usedGw = entry.current_event || picksGw;

  for (let gw = usedGw; gw >= Math.max(1, usedGw - 3); gw--) {
    try {
      picksData = await getManagerPicks(teamId, gw);
      usedGw = gw;
      break;
    } catch (/** @type {any} */ err) {
      if (err?.status !== 404) throw err;
    }
  }

  if (!picksData) {
    throw new Error('Tidak dapat menemukan data skuad untuk Team ID tersebut. Pastikan tim sudah terdaftar di musim ini.');
  }

  return {
    entry,
    history,
    picksData,
    liveTransfers: null,
    picksGw: usedGw,
    source: /** @type {'public'} */ ('public'),
    targetGw,
    targetEvent,
  };
}
