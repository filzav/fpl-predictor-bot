import { getUserTeam } from '../userStore.js';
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
  formatWelcomeMenu,
} from '../formatters.js';
import {
  mainMenuKeyboard,
  marketNavKeyboard,
  positionFilterKeyboard,
  teamActionKeyboard,
} from './keyboards.js';

/**
 * Register inline keyboard callback query handlers with in-place message editing
 * so mobile navigation stays clean inside a single interactive card.
 * @param {import('grammy').Bot} bot
 * @param {import('./runtime.js').BotRuntime} runtime
 */
export function registerCallbacks(
  bot,
  { editOrReplyHtml, requireUserTeam, safeRun, runTeamAnalysis }
) {
  bot.on('callback_query:data', async (ctx) => {
    const data = ctx.callbackQuery.data;
    await ctx.answerCallbackQuery().catch(() => {});

    await safeRun(
      ctx,
      async () => {
        if (data === 'cb:menu') {
          const saved = getUserTeam(ctx.from?.id);
          await editOrReplyHtml(ctx, formatWelcomeMenu(saved), {
            reply_markup: mainMenuKeyboard(),
          });
          return;
        }

        if (data.startsWith('cb:top:')) {
          const pos = data.split(':')[2] || 'ALL';
          const res = await getTopPredictions(pos, 10);
          await editOrReplyHtml(ctx, formatTopPredictions(res), {
            reply_markup: positionFilterKeyboard(pos),
          });
          return;
        }

        if (data === 'cb:captain') {
          const res = await getCaptainPicks();
          await editOrReplyHtml(ctx, formatCaptainPicks(res), {
            reply_markup: marketNavKeyboard({ activeView: 'captain' }),
          });
          return;
        }

        if (data === 'cb:diff') {
          const res = await getDifferentialPicks(8);
          await editOrReplyHtml(ctx, formatDifferentials(res), {
            reply_markup: marketNavKeyboard({ activeView: 'diff' }),
          });
          return;
        }

        const teamId = await requireUserTeam(ctx);
        if (!teamId) return;

        if (data === 'cb:myteam') {
          const analysis = await runTeamAnalysis(ctx, teamId, {
            includeTransfers: true,
            includeChips: true,
          });
          await editOrReplyHtml(ctx, formatMyTeamOverview(analysis), {
            reply_markup: teamActionKeyboard('myteam'),
          });
        } else if (data === 'cb:formation') {
          const analysis = await runTeamAnalysis(ctx, teamId, {
            includeTransfers: false,
            includeChips: false,
          });
          await editOrReplyHtml(ctx, formatFormationRecommendation(analysis), {
            reply_markup: teamActionKeyboard('formation'),
          });
        } else if (data === 'cb:transfer') {
          const analysis = await runTeamAnalysis(ctx, teamId, {
            includeTransfers: true,
            includeChips: false,
          });
          await editOrReplyHtml(ctx, formatTransferRecommendations(analysis), {
            reply_markup: teamActionKeyboard('transfer'),
          });
        } else if (data === 'cb:chips') {
          const analysis = await runTeamAnalysis(ctx, teamId, {
            includeTransfers: true,
            includeChips: true,
          });
          await editOrReplyHtml(ctx, formatChipRecommendations(analysis), {
            reply_markup: teamActionKeyboard('chips'),
          });
        }
      },
      { lockUser: true, showTyping: false }
    );
  });
}
