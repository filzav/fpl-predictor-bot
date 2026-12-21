import 'dotenv/config';
import http from 'node:http';
import { Bot, InlineKeyboard, webhookCallback } from 'grammy';
import { clearCache, getManagerEntry } from './fplApi.js';
import { getUserTeam, setUserTeam } from './userStore.js';
import {
  analyzeManagerTeam,
  getCaptainPicks,
  getDifferentialPicks,
  getTopPredictions,
  searchPlayerAnalysis,
} from './service.js';
import {
  esc,
  formatCaptainPicks,
  formatChipRecommendations,
  formatDifferentials,
  formatFormationRecommendation,
  formatMyTeamOverview,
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

const bot = new Bot(token);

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

async function requireUserTeam(ctx) {
  const saved = getUserTeam(ctx.from?.id);
  if (!saved) {
    await ctx.reply(
      'ℹ️ Kamu belum menghubungkan FPL Team ID.\n\n' +
        'Ketik: <code>/setteam TEAM_ID</code>\n' +
        'Contoh: <code>/setteam 123456</code>\n\n' +
        '💡 <i>Cara cari Team ID: buka web FPL → klik tab <b>Points</b> → lihat angka di URL: <code>fantasy.premierleague.com/entry/<b>ANGKA_INI</b>/event/...</code></i>',
      { parse_mode: 'HTML' }
    );
    return null;
  }
  return saved.teamId;
}

async function safeRun(ctx, fn) {
  try {
    await fn();
  } catch (err) {
    console.error('Bot error:', err);
    const msg =
      err?.status === 404
        ? '❌ Data tidak ditemukan di FPL API. Pastikan Team ID benar dan musim sedang aktif.'
        : err?.status === 503
          ? '⏳ Server FPL sedang update/maintenance. Coba lagi beberapa menit lagi ya!'
          : `❌ Terjadi error: ${esc(err?.message || 'Gagal mengambil data FPL')}`;
    await ctx.reply(msg, { parse_mode: 'HTML' });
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
    '• <code>/captain</code> — Rekomendasi Captain &amp; Differential Captain',
    '• <code>/diff</code> — Pemain Differential (ownership &lt; 10%)',
    '• <code>/setteam &lt;ID&gt;</code> — Hubungkan FPL Team ID kamu',
    '• <code>/myteam</code> — Ringkasan kondisi skuad kamu GW ini',
    '• <code>/formation</code> — Rekomendasi formasi &amp; Starting XI terbaik',
    '• <code>/transfer [FT]</code> — Rekomendasi pemain yang harus dijual/dibeli',
    '• <code>/chips</code> atau <code>/powerup</code> — Saran kapan pakai Wildcard, Free Hit, Bench Boost, Triple Captain',
    '• <code>/refresh</code> — Ambil ulang data terbaru dari server FPL',
  ].join('\n');

  await ctx.reply(text, {
    parse_mode: 'HTML',
    reply_markup: mainMenuKeyboard(),
  });
});

bot.command(['gw', 'top'], async (ctx) => {
  await safeRun(ctx, async () => {
    const arg = (ctx.match || '').trim().toUpperCase();
    const validPos = ['ALL', 'GKP', 'DEF', 'MID', 'FWD'];
    const pos = validPos.includes(arg) ? arg : 'ALL';
    const data = await getTopPredictions(pos, 10);
    await ctx.reply(formatTopPredictions(data), {
      parse_mode: 'HTML',
      reply_markup: positionFilterKeyboard(),
    });
  });
});

bot.command('player', async (ctx) => {
  await safeRun(ctx, async () => {
    const query = (ctx.match || '').trim();
    if (!query) {
      await ctx.reply('Ketik nama pemainnya ya, contoh: <code>/player Salah</code>', {
        parse_mode: 'HTML',
      });
      return;
    }
    const data = await searchPlayerAnalysis(query);
    await ctx.reply(formatPlayerDetail(data), { parse_mode: 'HTML' });
  });
});

bot.command('captain', async (ctx) => {
  await safeRun(ctx, async () => {
    const data = await getCaptainPicks();
    await ctx.reply(formatCaptainPicks(data), { parse_mode: 'HTML' });
  });
});

bot.command('diff', async (ctx) => {
  await safeRun(ctx, async () => {
    const data = await getDifferentialPicks(8);
    await ctx.reply(formatDifferentials(data), { parse_mode: 'HTML' });
  });
});

bot.command('setteam', async (ctx) => {
  await safeRun(ctx, async () => {
    const raw = (ctx.match || '').trim();
    const teamId = Number(raw);
    if (!raw || !Number.isInteger(teamId) || teamId <= 0) {
      await ctx.reply(
        'Format salah. Ketik: <code>/setteam 123456</code>\n\n' +
          '💡 <i>Cara cari Team ID: buka web FPL → tab <b>Points</b> → ambil angka di URL <code>/entry/ANGKA_INI/event/...</code></i>',
        { parse_mode: 'HTML' }
      );
      return;
    }

    const entry = await getManagerEntry(teamId);
    const label = `${entry.name} (${entry.player_first_name} ${entry.player_last_name})`;
    setUserTeam(ctx.from.id, teamId, label);

    await ctx.reply(
      `✅ Berhasil terhubung ke tim <b>${esc(label)}</b> (ID: <code>${teamId}</code>)!\n\n` +
        'Sekarang kamu bisa langsung cek analisis tim kamu pakai tombol di bawah:',
      { parse_mode: 'HTML', reply_markup: teamActionKeyboard() }
    );
  });
});

bot.command('myteam', async (ctx) => {
  await safeRun(ctx, async () => {
    const teamId = await requireUserTeam(ctx);
    if (!teamId) return;
    const analysis = await analyzeManagerTeam(teamId);
    await ctx.reply(formatMyTeamOverview(analysis), {
      parse_mode: 'HTML',
      reply_markup: teamActionKeyboard(),
    });
  });
});

bot.command('formation', async (ctx) => {
  await safeRun(ctx, async () => {
    const teamId = await requireUserTeam(ctx);
    if (!teamId) return;
    const analysis = await analyzeManagerTeam(teamId);
    await ctx.reply(formatFormationRecommendation(analysis), {
      parse_mode: 'HTML',
      reply_markup: teamActionKeyboard(),
    });
  });
});

bot.command('transfer', async (ctx) => {
  await safeRun(ctx, async () => {
    const teamId = await requireUserTeam(ctx);
    if (!teamId) return;
    const ftArg = Number((ctx.match || '').trim());
    const freeTransfers = Number.isInteger(ftArg) && ftArg >= 1 && ftArg <= 5 ? ftArg : 1;
    const analysis = await analyzeManagerTeam(teamId, { freeTransfers });
    await ctx.reply(formatTransferRecommendations(analysis), {
      parse_mode: 'HTML',
      reply_markup: teamActionKeyboard(),
    });
  });
});

bot.command(['chips', 'powerup'], async (ctx) => {
  await safeRun(ctx, async () => {
    const teamId = await requireUserTeam(ctx);
    if (!teamId) return;
    const analysis = await analyzeManagerTeam(teamId);
    await ctx.reply(formatChipRecommendations(analysis), {
      parse_mode: 'HTML',
      reply_markup: teamActionKeyboard(),
    });
  });
});

bot.command('refresh', async (ctx) => {
  clearCache();
  await ctx.reply('🔄 Cache data FPL dibersihkan! Command berikutnya akan mengambil data terbaru dari server FPL.');
});

// Inline keyboard callbacks
bot.on('callback_query:data', async (ctx) => {
  const data = ctx.callbackQuery.data;
  await ctx.answerCallbackQuery().catch(() => {});

  await safeRun(ctx, async () => {
    if (data.startsWith('cb:top:')) {
      const pos = data.split(':')[2] || 'ALL';
      const res = await getTopPredictions(pos, 10);
      await ctx.reply(formatTopPredictions(res), {
        parse_mode: 'HTML',
        reply_markup: positionFilterKeyboard(),
      });
      return;
    }

    if (data === 'cb:captain') {
      const res = await getCaptainPicks();
      await ctx.reply(formatCaptainPicks(res), { parse_mode: 'HTML' });
      return;
    }

    if (data === 'cb:diff') {
      const res = await getDifferentialPicks(8);
      await ctx.reply(formatDifferentials(res), { parse_mode: 'HTML' });
      return;
    }

    const teamId = await requireUserTeam(ctx);
    if (!teamId) return;
    const analysis = await analyzeManagerTeam(teamId);

    if (data === 'cb:myteam') {
      await ctx.reply(formatMyTeamOverview(analysis), {
        parse_mode: 'HTML',
        reply_markup: teamActionKeyboard(),
      });
    } else if (data === 'cb:formation') {
      await ctx.reply(formatFormationRecommendation(analysis), {
        parse_mode: 'HTML',
        reply_markup: teamActionKeyboard(),
      });
    } else if (data === 'cb:transfer') {
      await ctx.reply(formatTransferRecommendations(analysis), {
        parse_mode: 'HTML',
        reply_markup: teamActionKeyboard(),
      });
    } else if (data === 'cb:chips') {
      await ctx.reply(formatChipRecommendations(analysis), {
        parse_mode: 'HTML',
        reply_markup: teamActionKeyboard(),
      });
    }
  });
});

bot.catch((err) => {
  console.error('Unhandled Grammy error:', err);
});

// Register Telegram command menu hints
bot.api
  .setMyCommands([
    { command: 'start', description: 'Menu utama & panduan bot' },
    { command: 'gw', description: 'Prediksi top pemain GW ini' },
    { command: 'player', description: 'Cek detail prediksi pemain (/player Salah)' },
    { command: 'captain', description: 'Rekomendasi Captain & Differential' },
    { command: 'diff', description: 'Pemain Differential (ownership < 10%)' },
    { command: 'setteam', description: 'Hubungkan FPL Team ID kamu' },
    { command: 'myteam', description: 'Analisis lengkap tim kamu GW ini' },
    { command: 'formation', description: 'Rekomendasi formasi & Starting XI terbaik' },
    { command: 'transfer', description: 'Rekomendasi jual/beli pemain' },
    { command: 'chips', description: 'Rekomendasi pakai Power-Up / Chips' },
    { command: 'refresh', description: 'Muat ulang data terbaru dari FPL' },
  ])
  .catch((err) => console.warn('Gagal set command list:', err.message));

const webhookUrl = (process.env.WEBHOOK_URL || '').replace(/\/+$/, '');
const webhookSecret = process.env.WEBHOOK_SECRET || undefined;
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
