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
    .text('🔄 Transfer', 'cb:transfer')
    .row()
    .text('⚡ Power-Up / Chips', 'cb:chips');
}

/**
 * Position filter bar with active tab indicator + back to menu.
 * @param {string} [activePos]
 */
export function positionFilterKeyboard(activePos = 'ALL') {
  const pos = activePos.toUpperCase();
  /**
   * @param {string} code
   * @param {string} label
   */
  const tag = (code, label) => (pos === code ? `• ${label} •` : label);

  return new InlineKeyboard()
    .text(tag('ALL', 'Semua'), 'cb:top:ALL')
    .text(tag('GKP', 'GKP'), 'cb:top:GKP')
    .text(tag('DEF', 'DEF'), 'cb:top:DEF')
    .text(tag('MID', 'MID'), 'cb:top:MID')
    .text(tag('FWD', 'FWD'), 'cb:top:FWD')
    .row()
    .text('©️ Captain', 'cb:captain')
    .text('💎 Diff', 'cb:diff')
    .text('🏠 Menu', 'cb:menu');
}

/**
 * Team navigation keyboard with active view indicator + Home button.
 * @param {'myteam' | 'formation' | 'transfer' | 'chips' | null} [activeTab]
 */
export function teamActionKeyboard(activeTab = null) {
  /**
   * @param {string} key
   * @param {string} label
   */
  const tag = (key, label) => (activeTab === key ? `• ${label} •` : label);

  return new InlineKeyboard()
    .text(tag('myteam', '🏟️ Ringkasan'), 'cb:myteam')
    .text(tag('formation', '📐 Formasi'), 'cb:formation')
    .row()
    .text(tag('transfer', '🔄 Transfer'), 'cb:transfer')
    .text(tag('chips', '⚡ Chips'), 'cb:chips')
    .row()
    .text('⚽ Top GW', 'cb:top:ALL')
    .text('🏠 Menu', 'cb:menu');
}

/**
 * Compact footer navigation for standalone market views (captain, diff, player).
 * @param {{ positionCode?: string | null, activeView?: 'captain' | 'diff' | null }} [opts]
 */
export function marketNavKeyboard({ positionCode = null, activeView = null } = {}) {
  const kb = new InlineKeyboard();
  if (positionCode) {
    kb.text(`⚽ Top ${positionCode}`, `cb:top:${positionCode}`);
  } else {
    kb.text('⚽ Top GW', 'cb:top:ALL');
  }
  kb.text(activeView === 'captain' ? '• ©️ Captain •' : '©️ Captain', 'cb:captain');
  kb.row();
  kb.text(activeView === 'diff' ? '• 💎 Diff •' : '💎 Differentials', 'cb:diff');
  kb.text('🏠 Menu', 'cb:menu');
  return kb;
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
