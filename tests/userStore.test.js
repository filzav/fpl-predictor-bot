import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  _configureStorePathForTests,
  clearUserDraft,
  getUserDraft,
  getUserTeam,
  setUserDraft,
  setUserTeam,
} from '../src/userStore.js';

test('userStore handles corrupt JSON by creating a backup file and recovering gracefully', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fpl-store-corrupt-'));
  const tmpStore = path.join(tmpDir, 'users.json');

  try {
    fs.writeFileSync(tmpStore, '{ broken json !!!', 'utf8');
    _configureStorePathForTests(tmpStore);

    // Reading corrupt store must not throw and must create a .corrupt.* backup
    assert.equal(getUserTeam(123), null);
    const files = fs.readdirSync(tmpDir);
    assert.ok(files.some((f) => f.startsWith('users.json.corrupt.')));

    // Subsequent write succeeds cleanly
    setUserTeam(123, 555, 'Recovered FC');
    assert.equal(getUserTeam(123).teamId, 555);
  } finally {
    _configureStorePathForTests(null);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('userStore handles null userId, clearUserDraft return values, and same-teamId preserving draft', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fpl-store-edge-'));
  const tmpStore = path.join(tmpDir, 'users.json');

  try {
    _configureStorePathForTests(tmpStore);

    assert.equal(getUserTeam(null), null);
    assert.equal(getUserTeam(undefined), null);
    assert.equal(clearUserDraft(999), false);

    setUserTeam(10, 100, 'My Team');
    setUserDraft(10, { targetGw: 18, playerIds: [1, 2, 3], bankTenths: 25 });

    // Re-setting the SAME teamId keeps existing draft
    setUserTeam(10, 100, 'My Team Renamed');
    assert.equal(getUserDraft(10, 18)?.bankTenths, 25);

    // clearUserDraft returns true once, then false
    assert.equal(clearUserDraft(10), true);
    assert.equal(clearUserDraft(10), false);
    assert.equal(getUserDraft(10, 18), null);
  } finally {
    _configureStorePathForTests(null);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
