import { getUserTeam } from '../userStore.js';
import {
  comparePlayers,
  getCaptainPicks,
  getDifferentialPicks,
  getTopPredictions,
  searchPlayerAnalysis,
} from '../service.js';
import {
  esc,
  formatCaptainPicks,
  formatDifferentials,
  formatPlayerComparison,
  formatPlayerDetail,
  formatTopPredictions,
} from '../formatters.js';
import { mainMenuKeyboard, positionFilterKeyboard } from './keyboards.js';

/**
 * Register public (non-team) bot commands: /start, /help, /gw, /top, /player, /compare, /captain, /diff.
 * @param {import('grammy').Bot} bot
 * @param {import('./runtime.js').BotRuntime} runtime
 */
export function registerPublicCommands(bot, { replyHtml, safeRun }) {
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
        await replyHtml(
          ctx,
          'Ketik nama pemainnya ya, contoh: <code>/player Salah</code> atau <code>/player Gabriel ARS</code>'
        );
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
}
