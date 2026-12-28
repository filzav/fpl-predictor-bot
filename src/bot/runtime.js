import { getUserTeam } from '../userStore.js';
import { analyzeManagerTeam } from '../service.js';

const MAX_TG_LEN = 4000;

/**
 * @typedef {ReturnType<typeof createBotRuntime>} BotRuntime
 */

/**
 * Create shared runtime helpers (HTML reply/edit guard, typing indicator, rate limiting, locks, team lookup).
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
   * @param {string} text
   * @returns {string}
   */
  function truncateHtml(text) {
    return text.length <= MAX_TG_LEN
      ? text
      : `${text.slice(0, MAX_TG_LEN - 40)}\n\n<i>...(pesan dipotong)</i>`;
  }

  /**
   * Send a new HTML message respecting Telegram's 4096-character limit.
   * @param {import('grammy').Context} ctx
   * @param {string} text
   * @param {Record<string, unknown>} [extra]
   */
  async function replyHtml(ctx, text, extra = {}) {
    return ctx.reply(truncateHtml(text), { parse_mode: 'HTML', ...extra });
  }

  /**
   * Edit the current callback message in-place (clean mini-app feel, no chat spam!).
   * Gracefully ignores "message is not modified" and falls back to replyHtml if editing fails.
   * @param {import('grammy').Context} ctx
   * @param {string} text
   * @param {Record<string, unknown>} [extra]
   */
  async function editOrReplyHtml(ctx, text, extra = {}) {
    const safeText = truncateHtml(text);
    if (ctx.callbackQuery?.message) {
      try {
        return await ctx.editMessageText(safeText, { parse_mode: 'HTML', ...extra });
      } catch (/** @type {any} */ err) {
        const desc = String(err?.description || err?.message || '');
        if (desc.includes('message is not modified')) {
          return undefined;
        }
      }
    }
    return ctx.reply(safeText, { parse_mode: 'HTML', ...extra });
  }

  /**
   * Show subtle "typing..." indicator on mobile while fetching FPL API data.
   * @param {import('grammy').Context} ctx
   */
  async function sendTyping(ctx) {
    if (!ctx.callbackQuery) {
      await ctx.replyWithChatAction('typing').catch(() => {});
    }
  }

  /**
   * @param {import('grammy').Context} ctx
   * @returns {Promise<number | null>}
   */
  async function requireUserTeam(ctx) {
    const saved = getUserTeam(ctx.from?.id);
    if (!saved) {
      await editOrReplyHtml(
        ctx,
        '🔗 <b>Belum Ada Tim Terhubung</b>\n\n' +
          'Hubungkan FPL Team ID kamu dulu:\n' +
          '<code>/setteam 123456</code>\n\n' +
          '<blockquote>💡 <b>Cara cari Team ID:</b>\n' +
          'Buka web FPL → tab <b>Points</b> → salin angka di URL:\n' +
          '<code>fantasy.premierleague.com/entry/<b>ANGKA_INI</b>/event/...</code></blockquote>'
      );
      return null;
    }
    return saved.teamId;
  }

  /**
   * @param {import('grammy').Context} ctx
   * @param {() => Promise<void>} fn
   * @param {{ lockUser?: boolean, showTyping?: boolean }} [options]
   */
  async function safeRun(ctx, fn, { lockUser = false, showTyping = true } = {}) {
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
      if (showTyping) {
        await sendTyping(ctx);
      }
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
    editOrReplyHtml,
    sendTyping,
    requireUserTeam,
    safeRun,
    runTeamAnalysis,
    checkRefreshAccess,
  };
}
