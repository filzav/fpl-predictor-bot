import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STORE_PATH = path.resolve(__dirname, '..', 'data', 'users.json');

/** @type {string} */
let storePath = process.env.USER_STORE_PATH || DEFAULT_STORE_PATH;
/** @type {Record<string, any> | null} */
let memoryCache = null;

function ensureStoreDir() {
  const dir = path.dirname(storePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function loadFromDisk() {
  ensureStoreDir();
  if (!fs.existsSync(storePath)) {
    return {};
  }

  const raw = fs.readFileSync(storePath, 'utf8');
  if (!raw.trim()) return {};

  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (/** @type {any} */ err) {
    // Preserve corrupt file instead of silently wiping user data
    const backupPath = `${storePath}.corrupt.${Date.now()}`;
    try {
      fs.copyFileSync(storePath, backupPath);
      console.error(`⚠️ users.json korup, backup disimpan ke ${backupPath}:`, err?.message);
    } catch {
      console.error('⚠️ users.json korup dan gagal membuat backup:', err?.message);
    }
    return {};
  }
}

/** @returns {Record<string, any>} */
function readAll() {
  if (memoryCache !== null) {
    return memoryCache;
  }
  const loaded = loadFromDisk();
  memoryCache = loaded;
  return loaded;
}

function writeAll(data) {
  ensureStoreDir();
  memoryCache = data;

  const tmpPath = `${storePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, storePath);
}

/**
 * Test helper to isolate userStore onto a temporary path.
 */
export function _configureStorePathForTests(customPath) {
  storePath = customPath || DEFAULT_STORE_PATH;
  memoryCache = null;
}

export function setUserTeam(telegramUserId, teamId, managerName = '') {
  const users = readAll();
  const key = String(telegramUserId);
  const existing = users[key] || {};
  const numericTeamId = Number(teamId);

  // Clear old draft if user switches to a different FPL Team ID
  const nextRecord = {
    ...existing,
    teamId: numericTeamId,
    managerName,
    updatedAt: new Date().toISOString(),
  };
  if (existing.teamId && existing.teamId !== numericTeamId) {
    delete nextRecord.draft;
  }

  users[key] = nextRecord;
  writeAll(users);
}

/**
 * @param {number | string} telegramUserId
 * @param {{ targetGw: number, playerIds: number[], bankTenths?: number | null }} draft
 */
export function setUserDraft(telegramUserId, { targetGw, playerIds, bankTenths = null }) {
  const users = readAll();
  const key = String(telegramUserId);
  const existing = users[key] || {};
  users[key] = {
    ...existing,
    draft: {
      targetGw: Number(targetGw),
      playerIds: playerIds.map(Number),
      bankTenths: bankTenths !== null && bankTenths !== undefined ? Number(bankTenths) : null,
      updatedAt: new Date().toISOString(),
    },
  };
  writeAll(users);
}

export function clearUserDraft(telegramUserId) {
  const users = readAll();
  const key = String(telegramUserId);
  if (users[key]?.draft) {
    delete users[key].draft;
    writeAll(users);
    return true;
  }
  return false;
}

export function getUserDraft(telegramUserId, currentTargetGw) {
  const user = getUserTeam(telegramUserId);
  const draft = user?.draft;
  if (!draft) return null;
  // Auto-expire draft once deadline passes and targetGw advances
  if (currentTargetGw && draft.targetGw < currentTargetGw) {
    clearUserDraft(telegramUserId);
    return null;
  }
  return draft;
}

export function getUserTeam(telegramUserId) {
  if (telegramUserId === null || telegramUserId === undefined) return null;
  const users = readAll();
  return users[String(telegramUserId)] || null;
}
