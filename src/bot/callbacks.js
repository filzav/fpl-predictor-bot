import {
  getCaptainPicks,
  getDifferentialPicks,
  getTopPredictions,
} from '../service.js';
import {
  formatCaptainPicks,
  formatChipRecommendations,
  formatDifferentials,
  formatFormationRecommendation,
  formatMyTeamOverview,
  formatTopPredictions,
  formatTransferRecommendations,
} from '../formatters.js';
import { positionFilterKeyboard, teamActionKeyboard } from './keyboards.js';

/**
 * Register inline keyboard callback query handlers.
 * @param {import('grammy').Bot} bot
 * @param {import('./runtime.js').BotRuntime} runtime
 */
export function registerCallbacks(bot, { replyHtml, requireUserTeam, safeRun, runTeamAnalysis }) {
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
}
