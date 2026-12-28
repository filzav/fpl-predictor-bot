import 'dotenv/config';
import http from 'node:http';
import { Bot, InlineKeyboard, webhookCallback } from 'grammy';
import { clearCache, getManagerEntry } from './fplApi.js';
import {
  clearUserDraft,
  getUserTeam,
  setUserDraft,
  setUserTeam,
} from './userStore.js';
import {
  analyzeManagerTeam,
  comparePlayers,
  getCaptainPicks,
  getDifferentialPicks,
  getTopPredictions,
  parseDraftSquad,
  searchPlayerAnalysis,
} from './service.js';
import {
  esc,
  formatCaptainPicks,
  formatChipRecommendations,
  formatDifferentials,
  formatFormationRecommendation,
  formatMyTeamOverview,
  formatPlayerComparison,
  formatPlayerDetail,
  formatTopPredictions,
  formatTransferRecommendations,
} from './formatters.js';

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token || token === 'paste_token_bot_kamu_di_sini') {
  console.error('❌ TELEGRAM_BOT_TOKEN belum diatur!');
  console.error('👉 Salin .env.example menjadi .env lalu masukkan token bot dari @BotFather.');
  process.exit(1);
}

const webhookUrl = (process.env.WEBHOOK_URL || '').replace(/\/+$/, '');
const webhookSecret = (process.env.WEBHOOK_SECRET || '').trim();
if (webhookUrl && !webhookSecret) {
  console.error('❌ WEBHOOK_SECRET wajib diatur saat WEBHOOK_URL digunakan (mencegah forged webhook request).');
  process.exit(1);
}

const ownerTelegramId = (process.env.FPL_OWNER_TELEGRAM_ID || '').trim();
if (process.env.FPL_COOKIE && !ownerTelegramId) {
  console.warn(
    '⚠️ SECURITY WARNING: FPL_COOKIE aktif tanpa FPL_OWNER_TELEGRAM_ID! ' +
      'Disarankan set FPL_OWNER_TELEGRAM_ID di .env agar cookie sesi kamu tidak terpakai oleh user Telegram lain.'
  );
}

const bot = new Bot(token);

// Per-user rate limiting & concurrency lock to prevent double-click/spam abuse
const USER_COOLDOWN_MS = 1500;
const REFRESH_COOLDOWN_MS = 60_000;
const lastActionAt = new Map();
const activeUsers = new Set();
let lastRefreshAt = 0;

function mainMenuKeyboard() {
  return new InlineKeyboard()
    .text('⚽ Top Pemain GW', 'cb:top:ALL')
    .text('©️ Captain', 'cb:captain')
    .row()
    .text('💎 Differentials', 'cb:diff')
    .text('🏟️ Tim Saya', 'cb:myteam')
    .row()
    .text('📐 Formasi', 'cb:formation')
    .text('🔄 Jual/Beli', 'cb:transfer')
    .row()
    .text('⚡ Power-Up / Chips', 'cb:chips');
}

function positionFilterKeyboard() {
  return new InlineKeyboard()
    .text('Semua', 'cb:top:ALL')
    .text('GKP', 'cb:top:GKP')
    .text('DEF', 'cb:top:DEF')
    .text('MID', 'cb:top:MID')
    .text('FWD', 'cb:top:FWD');
}

function teamActionKeyboard() {
  return new InlineKeyboard()
    .text('📐 Formasi Optimal', 'cb:formation')
    .text('🔄 Rekomendasi Transfer', 'cb:transfer')
    .row()
    .text('⚡ Power-Up / Chips', 'cb:chips')
    .text('⚽ Top Pemain GW', 'cb:top:ALL');
}

const MAX_TG_LEN = 4000;

/**
 * Send HTML reply safely respecting Telegram's 4096-character limit.
 */
async function replyHtml(ctx, text, extra = {}) {
  const safeText =
    text.length <= MAX_TG_LEN
      ? text
      : `${text.slice(0, MAX_TG_LEN - 40)}\n\n<i>...(pesan dipotong)</i>`;
  return ctx.reply(safeText, { parse_mode: 'HTML', ...extra });
}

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

async function safeRun(ctx, fn, { lockUser = false } = {}) {
  const userId = ctx.from?.id ? String(ctx.from.id) : null;

  if (userId) {
    const now = Date.now();
    const prev = lastActionAt.get(userId) || 0;
    if (now - prev < USER_COOLDOWN_MS) {
      return; // Silently drop rapid spam/double-click
    }
    if (lockUser && activeUsers.has(userId)) {
      return; // Already processing a request for this user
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
  } catch (err) {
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

bot.command(['start', 'help'], async (ctx) => {
  const saved = getUserTeam(ctx.from?.id);
  const linkedNote = saved
    ? `✅ Tim terhubung: <b>${esc(saved.managerName || `ID ${saved.teamId}`)}</b> (ID: <code>${saved.teamId}</code>)`
    : '🔗 Belum ada tim terhubung — ketik <code>/setteam TEAM_ID</code> untuk fitur analisis tim!';

  const text = [
    '⚽ <b>FPL Predictor &amp; Strategist Bot</b>',
    'Bot prediksi pemain mingguan, rombak transfer (jual/beli), optimasi formasi, dan strategi chips berbasis Official FPL API.',
    '',
    linkedNote,
    '',
    '<b>📋 Daftar Command:</b>',
    '• <code>/gw</code> atau <code>/top [GKP|DEF|MID|FWD]</code> — Prediksi top pemain GW ini',
    '• <code>/player &lt;nama&gt;</code> — Analisis detail 1 pemain + jadwal 5 GW',
    '• <code>/compare &lt;A&gt; vs &lt;B&gt;</code> — Bandingkan 2 pemain head-to-head',
    '• <code>/captain</code> — Rekomendasi Captain &amp; Differential Captain',
    '• <code>/diff</code> — Pemain Differential (ownership &lt; 10%)',
    '• <code>/setteam &lt;ID&gt;</code> — Hubungkan FPL Team ID kamu',
    '• <code>/draft &lt;15 pemain&gt;</code> — Input skuad Wildcard/transfer sebelum deadline',
    '• <code>/cleardraft</code> — Hapus skuad draft &amp; balik ke data FPL',
    '• <code>/myteam</code> — Ringkasan kondisi skuad kamu GW ini',
    '• <code>/formation</code> — Rekomendasi formasi &amp; Starting XI terbaik',
    '• <code>/transfer [FT]</code> — Rekomendasi pemain yang harus dijual/dibeli',
    '• <code>/chips</code> atau <code>/powerup</code> — Saran kapan pakai Wildcard, Free Hit, Bench Boost, Triple Captain',
    '• <code>/refresh</code> — Ambil ulang data terbaru dari server FPL',
  ].join('\n');

  await replyHtml(ctx, text, { reply_markup: mainMenuKeyboard() });
});

bot.command(['gw', 'top'], async (ctx) => {
  await safeRun(ctx, async () => {
    const arg = (ctx.match || '').trim().toUpperCase();
    const validPos = ['ALL', 'GKP', 'DEF', 'MID', 'FWD'];
    const pos = validPos.includes(arg) ? arg : 'ALL';
    const data = await getTopPredictions(pos, 10);
    await replyHtml(ctx, formatTopPredictions(data), {
      reply_markup: positionFilterKeyboard(),
    });
  });
});

bot.command('player', async (ctx) => {
  await safeRun(ctx, async () => {
    const query = (ctx.match || '').trim();
    if (!query) {
      await replyHtml(ctx, 'Ketik nama pemainnya ya, contoh: <code>/player Salah</code> atau <code>/player Gabriel ARS</code>');
      return;
    }
    const data = await searchPlayerAnalysis(query);
    await replyHtml(ctx, formatPlayerDetail(data));
  });
});

bot.command('compare', async (ctx) => {
  await safeRun(ctx, async () => {
    const raw = (ctx.match || '').trim();
    const parts = raw
      .split(/\s+vs\.?\s+|\s*[,|]\s*/i)
      .map((s) => s.trim())
      .filter(Boolean);

    if (parts.length < 2) {
      await replyHtml(
        ctx,
        'Format: <code>/compare Pemain1 vs Pemain2</code>\nContoh: <code>/compare Haaland vs Wirtz</code> atau <code>/compare Silva MCI vs Silva FUL</code>'
      );
      return;
    }

    const res = await comparePlayers(parts[0], parts[1]);
    await replyHtml(ctx, formatPlayerComparison(res));
  });
});

bot.command('draft', async (ctx) => {
  await safeRun(
    ctx,
    async () => {
      const teamId = await requireUserTeam(ctx);
      if (!teamId) return;

      const raw = (ctx.match || '').trim();
      if (!raw) {
        await replyHtml(
          ctx,
          '📝 <b>Cara pakai /draft (skuad sebelum deadline):</b>\n' +
            'Kirim 15 nama pemain dipisahkan koma atau baris baru (2 GKP, 5 DEF, 5 MID, 3 FWD). Bisa tambah kode klub (mis. <code>Gabriel ARS</code>) dan sisa bank opsional (<code>bank: 1.5</code>).\n\n' +
            'Contoh:\n<code>/draft Verbruggen, Dubravka, Gabriel ARS, Muharemovic, De Cuyper, O\'Shea, Bogle, Odegaard, Rogers, Wirtz, Barnes, Gross, Haaland, Calvert-Lewin, Kusi-Asare, bank: 0.5</code>\n\n' +
            '<i>Draft otomatis terhapus setelah deadline GW lewat, atau ketik <code>/cleardraft</code> kapan saja.</i>'
        );
        return;
      }

      const parsed = await parseDraftSquad(raw);
      if (!parsed.ok) {
        const errs = [];
        if (parsed.notFound.length) {
          errs.push(`• Tidak ditemukan: <b>${esc(parsed.notFound.join(', '))}</b>`);
        }
        if (parsed.duplicates.length) {
          errs.push(`• Duplikat: <b>${esc(parsed.duplicates.join(', '))}</b>`);
        }
        if (!parsed.isValidComposition) {
          errs.push(
            `• Komposisi terbaca (${parsed.players.length}/15): ` +
              `GKP ${parsed.counts[1]}/2, DEF ${parsed.counts[2]}/5, MID ${parsed.counts[3]}/5, FWD ${parsed.counts[4]}/3`
          );
        }
        await replyHtml(
          ctx,
          `❌ Draft skuad belum valid:\n${errs.join('\n')}\n\nPastikan total 15 pemain (2 GKP, 5 DEF, 5 MID, 3 FWD). Jika nama pasaran salah posisi, tambahkan kode klub (mis. <code>Silva MCI</code>).`
        );
        return;
      }

      setUserDraft(ctx.from.id, {
        targetGw: parsed.gwInfo.targetGw,
        playerIds: parsed.players.map((p) => p.id),
        bankTenths: parsed.bankTenths,
      });

      const summary = parsed.players.map((p) => `${p.webName} (${p.position})`).join(', ');
      const bankNote =
        parsed.bankTenths !== null
          ? `\n💰 Bank draft: <b>£${(parsed.bankTenths / 10).toFixed(1)}m</b>`
          : '';
      await replyHtml(
        ctx,
        `✅ <b>Skuad Draft GW${parsed.gwInfo.targetGw} tersimpan!</b>${bankNote}\n\n` +
          `📋 15 Pemain: <i>${esc(summary)}</i>\n\n` +
          'Sekarang /myteam, /formation, /transfer, dan /chips akan menganalisis skuad draft kamu (otomatis reset setelah deadline GW lewat):',
        { reply_markup: teamActionKeyboard() }
      );
    },
    { lockUser: true }
  );
});

bot.command('cleardraft', async (ctx) => {
  const cleared = clearUserDraft(ctx.from?.id);
  await ctx.reply(
    cleared
      ? '🗑️ Skuad draft dihapus. Analisis tim kembali memakai data resmi dari FPL API.'
      : 'ℹ️ Tidak ada skuad draft yang aktif saat ini.'
  );
});

bot.command('captain', async (ctx) => {
  await safeRun(ctx, async () => {
    const data = await getCaptainPicks();
    await replyHtml(ctx, formatCaptainPicks(data));
  });
});

bot.command('diff', async (ctx) => {
  await safeRun(ctx, async () => {
    const data = await getDifferentialPicks(8);
    await replyHtml(ctx, formatDifferentials(data));
  });
});

bot.command('setteam', async (ctx) => {
  await safeRun(
    ctx,
    async () => {
      const raw = (ctx.match || '').trim();
      const teamId = Number(raw);
      if (!raw || !Number.isInteger(teamId) || teamId <= 0) {
        await replyHtml(
          ctx,
          'Format salah. Ketik: <code>/setteam 123456</code>\n\n' +
            '💡 <i>Cara cari Team ID: buka web FPL → tab <b>Points</b> → ambil angka di URL <code>/entry/ANGKA_INI/event/...</code></i>'
        );
        return;
      }

      const entry = await getManagerEntry(teamId);
      const label = `${entry.name} (${entry.player_first_name} ${entry.player_last_name})`;
      setUserTeam(ctx.from.id, teamId, label);

      await replyHtml(
        ctx,
        `✅ Berhasil terhubung ke tim <b>${esc(label)}</b> (ID: <code>${teamId}</code>)!\n\n` +
          'Sekarang kamu bisa langsung cek analisis tim kamu pakai tombol di bawah:',
        { reply_markup: teamActionKeyboard() }
      );
    },
    { lockUser: true }
  );
});

async function runTeamAnalysis(ctx, teamId, options = {}) {
  return analyzeManagerTeam(teamId, {
    ...options,
    telegramUserId: ctx.from?.id ?? null,
  });
}

bot.command('myteam', async (ctx) => {
  await safeRun(
    ctx,
    async () => {
      const teamId = await requireUserTeam(ctx);
      if (!teamId) return;
      const analysis = await runTeamAnalysis(ctx, teamId, {
        includeTransfers: true,
        includeChips: true,
      });
      await replyHtml(ctx, formatMyTeamOverview(analysis), {
        reply_markup: teamActionKeyboard(),
      });
    },
    { lockUser: true }
  );
});

bot.command('formation', async (ctx) => {
  await safeRun(
    ctx,
    async () => {
      const teamId = await requireUserTeam(ctx);
      if (!teamId) return;
      const analysis = await runTeamAnalysis(ctx, teamId, {
        includeTransfers: false,
        includeChips: false,
      });
      await replyHtml(ctx, formatFormationRecommendation(analysis), {
        reply_markup: teamActionKeyboard(),
      });
    },
    { lockUser: true }
  );
});

bot.command('transfer', async (ctx) => {
  await safeRun(
    ctx,
    async () => {
      const teamId = await requireUserTeam(ctx);
      if (!teamId) return;
      const ftArg = Number((ctx.match || '').trim());
      const freeTransfers = Number.isInteger(ftArg) && ftArg >= 1 && ftArg <= 5 ? ftArg : null;
      const analysis = await runTeamAnalysis(ctx, teamId, {
        freeTransfers,
        includeTransfers: true,
        includeChips: false,
      });
      await replyHtml(ctx, formatTransferRecommendations(analysis), {
        reply_markup: teamActionKeyboard(),
      });
    },
    { lockUser: true }
  );
});

bot.command(['chips', 'powerup'], async (ctx) => {
  await safeRun(
    ctx,
    async () => {
      const teamId = await requireUserTeam(ctx);
      if (!teamId) return;
      const analysis = await runTeamAnalysis(ctx, teamId, {
        includeTransfers: true,
        includeChips: true,
      });
      await replyHtml(ctx, formatChipRecommendations(analysis), {
        reply_markup: teamActionKeyboard(),
      });
    },
    { lockUser: true }
  );
});

bot.command('refresh', async (ctx) => {
  const userId = String(ctx.from?.id ?? '');
  if (ownerTelegramId && userId !== ownerTelegramId) {
    await ctx.reply('⛔ Command /refresh hanya bisa dijalankan oleh pemilik bot.');
    return;
  }

  const now = Date.now();
  const elapsed = now - lastRefreshAt;
  if (!ownerTelegramId && elapsed < REFRESH_COOLDOWN_MS) {
    const waitSec = Math.ceil((REFRESH_COOLDOWN_MS - elapsed) / 1000);
    await ctx.reply(`⏳ Cache baru saja diperbarui. Tunggu ${waitSec} detik lagi ya.`);
    return;
  }

  lastRefreshAt = now;
  clearCache();
  await ctx.reply('🔄 Cache data FPL dibersihkan! Command berikutnya akan mengambil data terbaru dari server FPL.');
});

// Inline keyboard callbacks
bot.on('callback_query:data', async (ctx) => {
  const data = ctx.callbackQuery.data;
  await ctx.answerCallbackQuery().catch(() => {});

  await safeRun(
    ctx,
    async () => {
      if (data.startsWith('cb:top:')) {
        const pos = data.split(':')[2] || 'ALL';
        const res = await getTopPredictions(pos, 10);
        await replyHtml(ctx, formatTopPredictions(res), {
          reply_markup: positionFilterKeyboard(),
        });
        return;
      }

      if (data === 'cb:captain') {
        const res = await getCaptainPicks();
        await replyHtml(ctx, formatCaptainPicks(res));
        return;
      }

      if (data === 'cb:diff') {
        const res = await getDifferentialPicks(8);
        await replyHtml(ctx, formatDifferentials(res));
        return;
      }

      const teamId = await requireUserTeam(ctx);
      if (!teamId) return;

      if (data === 'cb:myteam') {
        const analysis = await runTeamAnalysis(ctx, teamId, {
          includeTransfers: true,
          includeChips: true,
        });
        await replyHtml(ctx, formatMyTeamOverview(analysis), {
          reply_markup: teamActionKeyboard(),
        });
      } else if (data === 'cb:formation') {
        const analysis = await runTeamAnalysis(ctx, teamId, {
          includeTransfers: false,
          includeChips: false,
        });
        await replyHtml(ctx, formatFormationRecommendation(analysis), {
          reply_markup: teamActionKeyboard(),
        });
      } else if (data === 'cb:transfer') {
        const analysis = await runTeamAnalysis(ctx, teamId, {
          includeTransfers: true,
          includeChips: false,
        });
        await replyHtml(ctx, formatTransferRecommendations(analysis), {
          reply_markup: teamActionKeyboard(),
        });
      } else if (data === 'cb:chips') {
        const analysis = await runTeamAnalysis(ctx, teamId, {
          includeTransfers: true,
          includeChips: true,
        });
        await replyHtml(ctx, formatChipRecommendations(analysis), {
          reply_markup: teamActionKeyboard(),
        });
      }
    },
    { lockUser: true }
  );
});

bot.catch((err) => {
  console.error('Unhandled Grammy error:', err);
});

// Skip setMyCommands on Cloud Run cold starts (K_SERVICE) to avoid unnecessary startup latency / 429s
if (!process.env.K_SERVICE && process.env.SKIP_SET_COMMANDS !== 'true') {
  bot.api
    .setMyCommands([
      { command: 'start', description: 'Menu utama & panduan bot' },
      { command: 'gw', description: 'Prediksi top pemain GW ini' },
      { command: 'player', description: 'Cek detail prediksi pemain (/player Salah)' },
      { command: 'compare', description: 'Bandingkan 2 pemain (/compare Haaland vs Wirtz)' },
      { command: 'captain', description: 'Rekomendasi Captain & Differential' },
      { command: 'diff', description: 'Pemain Differential (ownership < 10%)' },
      { command: 'setteam', description: 'Hubungkan FPL Team ID kamu' },
      { command: 'draft', description: 'Input skuad Wildcard/transfer sebelum deadline' },
      { command: 'cleardraft', description: 'Hapus skuad draft' },
      { command: 'myteam', description: 'Analisis lengkap tim kamu GW ini' },
      { command: 'formation', description: 'Rekomendasi formasi & Starting XI terbaik' },
      { command: 'transfer', description: 'Rekomendasi jual/beli pemain' },
      { command: 'chips', description: 'Rekomendasi pakai Power-Up / Chips' },
      { command: 'refresh', description: 'Muat ulang data terbaru dari FPL' },
    ])
    .catch((err) => console.warn('Gagal set command list:', err.message));
}

const port = Number(process.env.PORT || 8080);

if (webhookUrl) {
  const handleWebhook = webhookCallback(bot, 'http', {
    secretToken: webhookSecret,
  });

  const server = http.createServer(async (req, res) => {
    if (req.method === 'POST' && req.url === '/webhook') {
      return handleWebhook(req, res);
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('FPL Predictor Bot is running');
  });

  server.listen(port, async () => {
    console.log(`🚀 FPL Predictor Bot (Webhook mode) listening on port ${port}`);
    try {
      await bot.api.setWebhook(`${webhookUrl}/webhook`, {
        secret_token: webhookSecret,
      });
      console.log(`✅ Telegram webhook registered: ${webhookUrl}/webhook`);
    } catch (err) {
      console.error('❌ Gagal set webhook:', err.message);
    }
  });
} else {
  console.log('🚀 FPL Predictor Bot sedang berjalan (polling)... Tekan Ctrl+C untuk berhenti.');
  bot.start();
}
