import { getUserTeam } from '../userStore.js';
import { analyzeManagerTeam } from '../service.js';

const MAX_TG_LEN = 4000;

/**
 * @typedef {ReturnType<typeof createBotRuntime>} BotRuntime
 */

/**
 * Create shared runtime helpers (HTML reply guard, rate limiting, locks, team lookup).
 * @param {{ ownerTelegramId?: string, userCooldownMs?: number, refreshCooldownMs?: number }} [config]
 */
export function createBotRuntime({
  ownerTelegramId = '',
  userCooldownMs = 1500,
  refreshCooldownMs = 60_000,
} = {}) {
  /** @type {Map<string, number>} */
  const lastActionAt = new Map();
  /** @type {Set<string>} */
  const activeUsers = new Set();
  let lastRefreshAt = 0;

  /**
   * @param {import('grammy').Context} ctx
   * @param {string} text
   * @param {Record<string, unknown>} [extra]
   */
  async function replyHtml(ctx, text, extra = {}) {
    const safeText =
      text.length <= MAX_TG_LEN
        ? text
        : `${text.slice(0, MAX_TG_LEN - 40)}\n\n<i>...(pesan dipotong)</i>`;
    return ctx.reply(safeText, { parse_mode: 'HTML', ...extra });
  }

  /**
   * @param {import('grammy').Context} ctx
   * @returns {Promise<number | null>}
   */
  async function requireUserTeam(ctx) {
    const saved = getUserTeam(ctx.from?.id);
    if (!saved) {
      await replyHtml(
        ctx,
        'ℹ️ Kamu belum menghubungkan FPL Team ID.\n\n' +
          'Ketik: <code>/setteam TEAM_ID</code>\n' +
          'Contoh: <code>/setteam 123456</code>\n\n' +
          '💡 <i>Cara cari Team ID: buka web FPL → klik tab <b>Points</b> → lihat angka di URL: <code>fantasy.premierleague.com/entry/<b>ANGKA_INI</b>/event/...</code></i>'
      );
      return null;
    }
    return saved.teamId;
  }

  /**
   * @param {import('grammy').Context} ctx
   * @param {() => Promise<void>} fn
   * @param {{ lockUser?: boolean }} [options]
   */
  async function safeRun(ctx, fn, { lockUser = false } = {}) {
    const userId = ctx.from?.id ? String(ctx.from.id) : null;

    if (userId) {
      const now = Date.now();
      const prev = lastActionAt.get(userId) || 0;
      if (userCooldownMs > 0 && now - prev < userCooldownMs) {
        return;
      }
      if (lockUser && activeUsers.has(userId)) {
        return;
      }
      lastActionAt.set(userId, now);
      if (lastActionAt.size > 500) {
        for (const [k, ts] of lastActionAt) {
          if (now - ts > 60_000) lastActionAt.delete(k);
        }
      }
      if (lockUser) activeUsers.add(userId);
    }

    try {
      await fn();
    } catch (/** @type {any} */ err) {
      console.error('Bot error:', err);
      let msg = '❌ Terjadi kendala saat mengambil data FPL. Coba lagi sebentar ya!';
      if (err?.status === 404) {
        msg = '❌ Data tidak ditemukan di FPL API. Pastikan Team ID benar dan musim sedang aktif.';
      } else if (err?.status === 503 || err?.status === 429) {
        msg = '⏳ Server FPL sedang sibuk/maintenance. Coba lagi beberapa menit lagi ya!';
      } else if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        msg = '⏱️ Koneksi ke server FPL timeout. Coba ulangi beberapa saat lagi.';
      }
      await replyHtml(ctx, msg);
    } finally {
      if (userId && lockUser) activeUsers.delete(userId);
    }
  }

  /**
   * @param {import('grammy').Context} ctx
   * @param {number} teamId
   * @param {{ freeTransfers?: number | null, includeTransfers?: boolean, includeChips?: boolean }} [options]
   */
  async function runTeamAnalysis(ctx, teamId, options = {}) {
    return analyzeManagerTeam(teamId, {
      ...options,
      telegramUserId: ctx.from?.id ?? null,
    });
  }

  /**
   * Check & update global refresh cooldown for non-owner usage.
   * @param {string} userId
   * @returns {{ allowed: boolean, reason?: string }}
   */
  function checkRefreshAccess(userId) {
    if (ownerTelegramId && userId !== ownerTelegramId) {
      return {
        allowed: false,
        reason: '⛔ Command /refresh hanya bisa dijalankan oleh pemilik bot.',
      };
    }

    const now = Date.now();
    const elapsed = now - lastRefreshAt;
    if (!ownerTelegramId && elapsed < refreshCooldownMs) {
      const waitSec = Math.ceil((refreshCooldownMs - elapsed) / 1000);
      return {
        allowed: false,
        reason: `⏳ Cache baru saja diperbarui. Tunggu ${waitSec} detik lagi ya.`,
      };
    }

    lastRefreshAt = now;
    return { allowed: true };
  }

  return {
    replyHtml,
    requireUserTeam,
    safeRun,
    runTeamAnalysis,
    checkRefreshAccess,
  };
}
