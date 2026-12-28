import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBot } from '../src/bot.js';
import { clearCache } from '../src/fplApi.js';
import { _configureStorePathForTests } from '../src/userStore.js';
import { createMockFetch } from './helpers/mockFplData.js';

const FAKE_BOT_INFO = {
  id: 123456789,
  is_bot: true,
  first_name: 'FPL Test Bot',
  username: 'fpl_test_bot',
  can_join_groups: true,
  can_read_all_group_messages: false,
  supports_inline_queries: false,
  can_connect_to_business: false,
  has_main_web_app: false,
};

let updateCounter = 1;

function makeMessageUpdate(userId, text) {
  const id = updateCounter++;
  const entities = [];
  if (text.startsWith('/')) {
    const cmdLen = text.split(/\s/)[0].length;
    entities.push({ offset: 0, length: cmdLen, type: 'bot_command' });
  }
  return {
    update_id: id,
    message: {
      message_id: id,
      date: Math.floor(Date.now() / 1000),
      chat: { id: userId, type: 'private', first_name: 'Tester' },
      from: { id: userId, is_bot: false, first_name: 'Tester' },
      text,
      entities,
    },
  };
}

function makeCallbackUpdate(userId, data) {
  const id = updateCounter++;
  return {
    update_id: id,
    callback_query: {
      id: `cbq_${id}`,
      from: { id: userId, is_bot: false, first_name: 'Tester' },
      chat_instance: 'test_chat_instance',
      message: {
        message_id: id,
        date: Math.floor(Date.now() / 1000),
        chat: { id: userId, type: 'private', first_name: 'Tester' },
        text: 'menu',
      },
      data,
    },
  };
}

function setupE2EBot({ ownerTelegramId = '777', userCooldownMs = 0, refreshCooldownMs = 60_000 } = {}) {
  const bot = createBot('123456:TEST_TOKEN', {
    ownerTelegramId,
    userCooldownMs,
    refreshCooldownMs,
    botInfo: FAKE_BOT_INFO,
  });

  const apiCalls = [];
  bot.api.config.use(async (_prev, method, payload) => {
    apiCalls.push({ method, payload });
    if (method === 'sendMessage') {
      return {
        ok: true,
        result: {
          message_id: apiCalls.length,
          date: Math.floor(Date.now() / 1000),
          chat: { id: payload.chat_id, type: 'private' },
          text: payload.text,
        },
      };
    }
    return { ok: true, result: true };
  });

  const lastMessage = () => {
    const msgs = apiCalls.filter(
      (c) => c.method === 'sendMessage' || c.method === 'editMessageText'
    );
    return msgs[msgs.length - 1]?.payload || null;
  };

  const lastMethod = () => {
    const msgs = apiCalls.filter(
      (c) => c.method === 'sendMessage' || c.method === 'editMessageText'
    );
    return msgs[msgs.length - 1]?.method || null;
  };

  return { bot, apiCalls, lastMessage, lastMethod };
}

test('E2E: full Telegram command & inline callback user journey', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fpl-e2e-'));
  const tmpStore = path.join(tmpDir, 'users.json');
  const origFetch = global.fetch;
  const origCookie = process.env.FPL_COOKIE;

  try {
    delete process.env.FPL_COOKIE;
    _configureStorePathForTests(tmpStore);
    const { mockFetch, hitUrls } = createMockFetch({ targetGw: 17 });
    global.fetch = mockFetch;
    clearCache();

    const { bot, apiCalls, lastMessage, lastMethod } = setupE2EBot({ ownerTelegramId: '777', userCooldownMs: 0 });

    // 1. /start
    await bot.handleUpdate(makeMessageUpdate(777, '/start'));
    assert.match(lastMessage().text, /FPL Predictor/);
    assert.ok(lastMessage().reply_markup?.inline_keyboard?.length > 0);

    // 2. /gw DEF (verifies typing indicator + active DEF tab button)
    await bot.handleUpdate(makeMessageUpdate(777, '/gw DEF'));
    assert.ok(apiCalls.some((c) => c.method === 'sendChatAction' && c.payload.action === 'typing'));
    assert.match(lastMessage().text, /GW17 \(DEF\)/);
    assert.match(lastMessage().text, /De Cuyper/);
    const filterButtons = lastMessage().reply_markup.inline_keyboard.flat().map((b) => b.text);
    assert.ok(filterButtons.includes('• DEF •'));

    // 3. /player Odegaard (accent-insensitive)
    await bot.handleUpdate(makeMessageUpdate(777, '/player Odegaard'));
    assert.match(lastMessage().text, /Martin Ødegaard/);

    // 4. /compare Haaland vs Wirtz & self-compare
    await bot.handleUpdate(makeMessageUpdate(777, '/compare Haaland vs Wirtz'));
    assert.match(lastMessage().text, /Compare — GW17/);
    assert.match(lastMessage().text, /<pre>/);
    assert.match(lastMessage().text, /Haaland/);
    assert.match(lastMessage().text, /Wirtz/);

    await bot.handleUpdate(makeMessageUpdate(777, '/compare Haaland vs Haaland'));
    assert.match(lastMessage().text, /pemain yang sama/);

    // 5. /myteam before /setteam prompts linking
    await bot.handleUpdate(makeMessageUpdate(777, '/myteam'));
    assert.match(lastMessage().text, /Belum Ada Tim Terhubung/);

    // 6. /setteam invalid & valid
    await bot.handleUpdate(makeMessageUpdate(777, '/setteam abc'));
    assert.match(lastMessage().text, /Format salah/);

    await bot.handleUpdate(makeMessageUpdate(777, '/setteam 100'));
    assert.match(lastMessage().text, /Berhasil terhubung ke tim <b>FDE/);

    // 7. /draft with 15 players + bank: 1.5
    await bot.handleUpdate(
      makeMessageUpdate(
        777,
        "/draft Verbruggen, Dubravka, Gabriel ARS, Muharemovic, De Cuyper, O'Shea, Bogle, Odegaard, Rogers, Wirtz, Barnes, Gross, Haaland, Calvert-Lewin, Kusi-Asare, bank: 1.5"
      )
    );
    assert.match(lastMessage().text, /Skuad Draft GW17 tersimpan/);
    assert.match(lastMessage().text, /£1.5m/);

    // 8. /formation uses draft, skips /history/, and highlights active Formasi tab
    hitUrls.length = 0;
    await bot.handleUpdate(makeMessageUpdate(777, '/formation'));
    assert.match(lastMessage().text, /Skuad Draft GW17/);
    assert.match(lastMessage().text, /Verbruggen/);
    assert.equal(hitUrls.some((u) => u.includes('/history/')), false);
    const teamButtons = lastMessage().reply_markup.inline_keyboard.flat().map((b) => b.text);
    assert.ok(teamButtons.includes('• 📐 Formasi •'));

    // 9. /transfer 2
    await bot.handleUpdate(makeMessageUpdate(777, '/transfer 2'));
    assert.match(lastMessage().text, /FT: <b>2<\/b>/);
    assert.match(lastMessage().text, /£1.5m/);

    // 10. /chips
    await bot.handleUpdate(makeMessageUpdate(777, '/chips'));
    assert.match(lastMessage().text, /Power-Up &amp; Chips — GW17/);
    assert.match(lastMessage().text, /bboost \(GW1\)/);

    // 11. /cleardraft reverts back to public GW16 squad
    await bot.handleUpdate(makeMessageUpdate(777, '/cleardraft'));
    assert.match(lastMessage().text, /Skuad draft dihapus/);

    await bot.handleUpdate(makeMessageUpdate(777, '/formation'));
    assert.match(lastMessage().text, /Skuad terkunci GW16/);

    // 12. Inline button callback_query edits message IN-PLACE (no chat spam!)
    await bot.handleUpdate(makeCallbackUpdate(777, 'cb:captain'));
    assert.equal(lastMethod(), 'editMessageText');
    assert.match(lastMessage().text, /Rekomendasi Captain — GW17/);

    await bot.handleUpdate(makeCallbackUpdate(777, 'cb:diff'));
    assert.equal(lastMethod(), 'editMessageText');
    assert.match(lastMessage().text, /Pemain Differential — GW17/);

    await bot.handleUpdate(makeCallbackUpdate(777, 'cb:myteam'));
    assert.equal(lastMethod(), 'editMessageText');
    assert.match(lastMessage().text, /FDE/);

    // 13. Home button (cb:menu) returns to main menu in-place
    await bot.handleUpdate(makeCallbackUpdate(777, 'cb:menu'));
    assert.equal(lastMethod(), 'editMessageText');
    assert.match(lastMessage().text, /FPL Predictor &amp; Strategist/);
  } finally {
    global.fetch = origFetch;
    clearCache();
    _configureStorePathForTests(null);
    if (origCookie === undefined) delete process.env.FPL_COOKIE;
    else process.env.FPL_COOKIE = origCookie;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('E2E: security guards (/refresh owner check, per-user cooldown rate limit, sanitized 503 error)', async () => {
  const origFetch = global.fetch;

  try {
    const { mockFetch } = createMockFetch({ targetGw: 17 });
    global.fetch = mockFetch;
    clearCache();

    const { bot, apiCalls, lastMessage } = setupE2EBot({
      ownerTelegramId: '777',
      userCooldownMs: 2000,
    });

    // 1. Non-owner denied /refresh
    await bot.handleUpdate(makeMessageUpdate(999, '/refresh'));
    assert.match(lastMessage().text, /hanya bisa dijalankan oleh pemilik bot/);

    // 2. Owner allowed /refresh
    await bot.handleUpdate(makeMessageUpdate(777, '/refresh'));
    assert.match(lastMessage().text, /Cache data FPL dibersihkan/);

    // 3. Per-user rate limit drops immediate duplicate command within 2000ms
    const beforeCount = apiCalls.filter((c) => c.method === 'sendMessage').length;
    await bot.handleUpdate(makeMessageUpdate(888, '/captain'));
    await bot.handleUpdate(makeMessageUpdate(888, '/captain')); // dropped by cooldown
    const afterCount = apiCalls.filter((c) => c.method === 'sendMessage').length;
    assert.equal(afterCount - beforeCount, 1);

    // 4. FPL 503 maintenance returns sanitized friendly error (no stack/internal leak)
    const { mockFetch: failFetch } = createMockFetch({ forceStatus: 503 });
    global.fetch = failFetch;
    clearCache();

    await bot.handleUpdate(makeMessageUpdate(555, '/gw'));
    assert.match(lastMessage().text, /Server FPL sedang sibuk\/maintenance/);
  } finally {
    global.fetch = origFetch;
    clearCache();
  }
});
