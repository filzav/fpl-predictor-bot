import { Bot } from 'grammy';
import { createBotRuntime } from './bot/runtime.js';
import { registerPublicCommands } from './bot/publicCommands.js';
import { registerTeamCommands } from './bot/teamCommands.js';
import { registerCallbacks } from './bot/callbacks.js';

export {
  BOT_COMMANDS,
  mainMenuKeyboard,
  marketNavKeyboard,
  positionFilterKeyboard,
  teamActionKeyboard,
} from './bot/keyboards.js';

/**
 * Create and wire a configured Grammy Bot instance.
 * @param {string} token
 * @param {{
 *   ownerTelegramId?: string,
 *   userCooldownMs?: number,
 *   refreshCooldownMs?: number,
 *   botInfo?: NonNullable<import('grammy').BotConfig<import('grammy').Context>['botInfo']>
 * }} [options]
 */
export function createBot(
  token,
  {
    ownerTelegramId = (process.env.FPL_OWNER_TELEGRAM_ID || '').trim(),
    userCooldownMs = 1500,
    refreshCooldownMs = 60_000,
    botInfo = undefined,
  } = {}
) {
  const bot = new Bot(token, botInfo ? { botInfo } : undefined);
  const runtime = createBotRuntime({
    ownerTelegramId,
    userCooldownMs,
    refreshCooldownMs,
  });

  registerPublicCommands(bot, runtime);
  registerTeamCommands(bot, runtime);
  registerCallbacks(bot, runtime);

  bot.catch((err) => {
    console.error('Unhandled Grammy error:', err);
  });

  return bot;
}
