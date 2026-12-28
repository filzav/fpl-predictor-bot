import { getUserTeam } from '../userStore.js';
import {
  comparePlayers,
  getCaptainPicks,
  getDifferentialPicks,
  getTopPredictions,
  searchPlayerAnalysis,
} from '../service.js';
import {
  formatCaptainPicks,
  formatDifferentials,
  formatPlayerComparison,
  formatPlayerDetail,
  formatTopPredictions,
  formatWelcomeMenu,
} from '../formatters.js';
import {
  mainMenuKeyboard,
  marketNavKeyboard,
  positionFilterKeyboard,
} from './keyboards.js';

/**
 * Register public (non-team) bot commands: /start, /help, /gw, /top, /player, /compare, /captain, /diff.
 * @param {import('grammy').Bot} bot
 * @param {import('./runtime.js').BotRuntime} runtime
 */
export function registerPublicCommands(bot, { replyHtml, safeRun }) {
  bot.command(['start', 'help'], async (ctx) => {
    const saved = getUserTeam(ctx.from?.id);
    await replyHtml(ctx, formatWelcomeMenu(saved), {
      reply_markup: mainMenuKeyboard(),
    });
  });

  bot.command(['gw', 'top'], async (ctx) => {
    await safeRun(ctx, async () => {
      const arg = (ctx.match || '').trim().toUpperCase();
      const validPos = ['ALL', 'GKP', 'DEF', 'MID', 'FWD'];
      const pos = validPos.includes(arg) ? arg : 'ALL';
      const data = await getTopPredictions(pos, 10);
      await replyHtml(ctx, formatTopPredictions(data), {
        reply_markup: positionFilterKeyboard(pos),
      });
    });
  });

  bot.command('player', async (ctx) => {
    await safeRun(ctx, async () => {
      const query = (ctx.match || '').trim();
      if (!query) {
        await replyHtml(
          ctx,
          'Ketik nama pemainnya ya, contoh:\n<code>/player Salah</code> · <code>/player Gabriel ARS</code>'
        );
        return;
      }
      const data = await searchPlayerAnalysis(query);
      const posCode = data.matches[0]?.position || null;
      await replyHtml(ctx, formatPlayerDetail(data), {
        reply_markup: marketNavKeyboard({ positionCode: posCode }),
      });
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
      await replyHtml(ctx, formatPlayerComparison(res), {
        reply_markup: marketNavKeyboard({ positionCode: res.a?.position || null }),
      });
    });
  });

  bot.command('captain', async (ctx) => {
    await safeRun(ctx, async () => {
      const data = await getCaptainPicks();
      await replyHtml(ctx, formatCaptainPicks(data), {
        reply_markup: marketNavKeyboard({ activeView: 'captain' }),
      });
    });
  });

  bot.command('diff', async (ctx) => {
    await safeRun(ctx, async () => {
      const data = await getDifferentialPicks(8);
      await replyHtml(ctx, formatDifferentials(data), {
        reply_markup: marketNavKeyboard({ activeView: 'diff' }),
      });
    });
  });
}
