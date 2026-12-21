import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'users.json');

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    fs.writeFileSync(STORE_PATH, JSON.stringify({}, null, 2), 'utf8');
  }
}

function readAll() {
  ensureStore();
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
}

function writeAll(data) {
  ensureStore();
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf8');
}

export function setUserTeam(telegramUserId, teamId, managerName = '') {
  const users = readAll();
  const key = String(telegramUserId);
  const existing = users[key] || {};
  users[key] = {
    ...existing,
    teamId: Number(teamId),
    managerName,
    updatedAt: new Date().toISOString(),
  };
  writeAll(users);
}

export function setUserDraft(telegramUserId, { targetGw, playerIds, bankTenths = null }) {
  const users = readAll();
  const key = String(telegramUserId);
  const existing = users[key] || {};
  users[key] = {
    ...existing,
    draft: {
      targetGw: Number(targetGw),
      playerIds: playerIds.map(Number),
      bankTenths: bankTenths !== null ? Number(bankTenths) : null,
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
  const users = readAll();
  return users[String(telegramUserId)] || null;
}

export function removeUserTeam(telegramUserId) {
  const users = readAll();
  delete users[String(telegramUserId)];
  writeAll(users);
}
