const BASE_URL = 'https://fantasy.premierleague.com/api';

const DEFAULT_HEADERS = {
  'User-Agent': 'FPL-Predictor-Bot/1.0 (+https://github.com/fpl-predictor-bot)',
  Accept: 'application/json',
};

const cache = new Map();

function getCacheTtlMs() {
  const mins = Number(process.env.FPL_CACHE_TTL_MINUTES || 15);
  return (Number.isFinite(mins) && mins > 0 ? mins : 15) * 60 * 1000;
}

async function fetchJson(path, ttlMs = getCacheTtlMs()) {
  const now = Date.now();
  const cached = cache.get(path);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const url = `${BASE_URL}${path}`;
  const response = await fetch(url, { headers: DEFAULT_HEADERS });

  if (!response.ok) {
    const err = new Error(`FPL API error ${response.status} on ${path}`);
    err.status = response.status;
    throw err;
  }

  const data = await response.json();
  if (ttlMs > 0) {
    cache.set(path, { data, expiresAt: now + ttlMs });
  }
  return data;
}

export function clearCache() {
  cache.clear();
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
 * Optional authenticated endpoint: returns live upcoming GW squad (including pending transfers & Wildcard).
 * Requires FPL_COOKIE in environment (e.g. "pl_profile=...; sessionid=...").
 */
export async function getMyTeamLive(teamId, cookie = process.env.FPL_COOKIE) {
  if (!cookie || !cookie.trim()) return null;

  const url = `${BASE_URL}/my-team/${teamId}/`;
  const response = await fetch(url, {
    headers: {
      ...DEFAULT_HEADERS,
      Cookie: cookie.trim(),
    },
  });

  if (response.status === 401 || response.status === 403 || response.status === 404) {
    return null;
  }
  if (!response.ok) {
    return null;
  }

  return response.json();
}

/**
 * Determine:
 * - targetGw: the upcoming GW we want to predict & optimize for
 * - picksGw: the most recent GW with available picks (current or last finished)
 */
export function resolveGameweeks(events) {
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
    isSeasonOver: !nextEvent && Boolean(currentEvent?.finished),
  };
}

/**
 * Fetch manager's latest squad picks, falling back to earlier GWs if needed.
 */
export async function getLatestManagerSquad(teamId, events) {
  const { picksGw, targetGw, targetEvent } = resolveGameweeks(events);
  const [entry, history, liveMyTeam] = await Promise.all([
    getManagerEntry(teamId),
    getManagerHistory(teamId),
    getMyTeamLive(teamId).catch(() => null),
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
      source: 'live',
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
    } catch (err) {
      if (err.status !== 404) throw err;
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
    source: 'public',
    targetGw,
    targetEvent,
  };
}
