import { clearCache, getManagerEntry } from '../fplApi.js';
import { clearUserDraft, setUserDraft, setUserTeam } from '../userStore.js';
import { parseDraftSquad } from '../service.js';
import {
  esc,
  formatChipRecommendations,
  formatFormationRecommendation,
  formatMyTeamOverview,
  formatTransferRecommendations,
} from '../formatters.js';
import { teamActionKeyboard } from './keyboards.js';

/**
 * Register manager-specific & admin commands:
 * /setteam, /draft, /cleardraft, /myteam, /formation, /transfer, /chips, /powerup, /refresh.
 * @param {import('grammy').Bot} bot
 * @param {import('./runtime.js').BotRuntime} runtime
 */
export function registerTeamCommands(
  bot,
  { replyHtml, requireUserTeam, safeRun, runTeamAnalysis, checkRefreshAccess }
) {
  bot.command('setteam', async (ctx) => {
    await safeRun(
      ctx,
      async () => {
        const raw = (ctx.match || '').trim();
        const teamId = Number(raw);
        if (!raw || !Number.isInteger(teamId) || teamId <= 0) {
          await replyHtml(
            ctx,
            '❌ <b>Format salah</b>\nKetik: <code>/setteam 123456</code>\n\n' +
              '<blockquote>💡 <b>Cara cari Team ID:</b>\n' +
              'Buka web FPL → tab <b>Points</b> → ambil angka di URL <code>/entry/ANGKA_INI/event/...</code></blockquote>'
          );
          return;
        }

        const entry = await getManagerEntry(teamId);
        const label = `${entry.name} (${entry.player_first_name} ${entry.player_last_name})`;
        if (ctx.from?.id) {
          setUserTeam(ctx.from.id, teamId, label);
        }

        await replyHtml(
          ctx,
          `✅ Berhasil terhubung ke tim <b>${esc(label)}</b>\n🆔 Team ID: <code>${teamId}</code>\n\n` +
            '<i>Pilih analisis tim kamu di bawah 👇</i>',
          { reply_markup: teamActionKeyboard() }
        );
      },
      { lockUser: true }
    );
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
            '📝 <b>Cara pakai /draft (skuad sebelum deadline)</b>\n' +
              'Kirim 15 nama pemain dipisahkan koma atau baris baru (2 GKP, 5 DEF, 5 MID, 3 FWD). Bisa tambah kode klub (<code>Gabriel ARS</code>) dan sisa bank (<code>bank: 1.5</code>).\n\n' +
              '<blockquote><code>/draft Verbruggen, Dubravka, Gabriel ARS, Muharemovic, De Cuyper, O\'Shea, Bogle, Odegaard, Rogers, Wirtz, Barnes, Gross, Haaland, Calvert-Lewin, Kusi-Asare, bank: 0.5</code></blockquote>\n\n' +
              '<i>Otomatis terhapus setelah deadline GW lewat, atau ketik <code>/cleardraft</code> kapan saja.</i>'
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
                `GKP ${parsed.counts[1]}/2 · DEF ${parsed.counts[2]}/5 · MID ${parsed.counts[3]}/5 · FWD ${parsed.counts[4]}/3`
            );
          }
          await replyHtml(
            ctx,
            `❌ <b>Draft skuad belum valid</b>\n<blockquote>${errs.join('\n')}</blockquote>\n\n` +
              'Pastikan total 15 pemain (2 GKP, 5 DEF, 5 MID, 3 FWD). Jika nama pasaran salah posisi, tambahkan kode klub (mis. <code>Silva MCI</code>).'
          );
          return;
        }

        if (ctx.from?.id) {
          setUserDraft(ctx.from.id, {
            targetGw: parsed.gwInfo.targetGw,
            playerIds: parsed.players.map((p) => p.id),
            bankTenths: parsed.bankTenths,
          });
        }

        const summary = parsed.players.map((p) => `${p.webName} (${p.position})`).join(', ');
        const bankNote =
          parsed.bankTenths !== null
            ? `\n💰 Bank draft: <b>£${(parsed.bankTenths / 10).toFixed(1)}m</b>`
            : '';
        await replyHtml(
          ctx,
          `✅ <b>Skuad Draft GW${parsed.gwInfo.targetGw} tersimpan!</b>${bankNote}\n\n` +
            `<blockquote>📋 ${esc(summary)}</blockquote>\n\n` +
            '<i>Pilih menu di bawah untuk langsung analisis skuad draft kamu 👇</i>',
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
          reply_markup: teamActionKeyboard('myteam'),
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
          reply_markup: teamActionKeyboard('formation'),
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
          reply_markup: teamActionKeyboard('transfer'),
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
          reply_markup: teamActionKeyboard('chips'),
        });
      },
      { lockUser: true }
    );
  });

  bot.command('refresh', async (ctx) => {
    const userId = String(ctx.from?.id ?? '');
    const access = checkRefreshAccess(userId);
    if (!access.allowed) {
      await ctx.reply(access.reason || '⛔ Tidak diizinkan.');
      return;
    }

    clearCache();
    await ctx.reply(
      '🔄 Cache data FPL dibersihkan! Command berikutnya akan mengambil data terbaru dari server FPL.'
    );
  });
}
