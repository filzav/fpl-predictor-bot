import { InlineKeyboard } from 'grammy';

export function mainMenuKeyboard() {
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

export function positionFilterKeyboard() {
  return new InlineKeyboard()
    .text('Semua', 'cb:top:ALL')
    .text('GKP', 'cb:top:GKP')
    .text('DEF', 'cb:top:DEF')
    .text('MID', 'cb:top:MID')
    .text('FWD', 'cb:top:FWD');
}

export function teamActionKeyboard() {
  return new InlineKeyboard()
    .text('📐 Formasi Optimal', 'cb:formation')
    .text('🔄 Rekomendasi Transfer', 'cb:transfer')
    .row()
    .text('⚡ Power-Up / Chips', 'cb:chips')
    .text('⚽ Top Pemain GW', 'cb:top:ALL');
}

export const BOT_COMMANDS = [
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
];
