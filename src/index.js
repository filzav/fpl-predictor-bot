import 'dotenv/config';
import http from 'node:http';
import { webhookCallback } from 'grammy';
import { BOT_COMMANDS, createBot } from './bot.js';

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

const bot = createBot(token, { ownerTelegramId });

// Skip setMyCommands on Cloud Run cold starts (K_SERVICE) to avoid unnecessary startup latency / 429s
if (!process.env.K_SERVICE && process.env.SKIP_SET_COMMANDS !== 'true') {
  bot.api
    .setMyCommands(BOT_COMMANDS)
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
      console.error('❌ Gagal set webhook:', err instanceof Error ? err.message : String(err));
    }
  });
} else {
  console.log('🚀 FPL Predictor Bot sedang berjalan (polling)... Tekan Ctrl+C untuk berhenti.');
  bot.start();
}
