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
  users[String(telegramUserId)] = {
    teamId: Number(teamId),
    managerName,
    updatedAt: new Date().toISOString(),
  };
  writeAll(users);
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
