/**
 * @typedef {import('../types.js').ManagerAnalysis} ManagerAnalysis
 */

/**
 * Escape HTML special characters for Telegram HTML parse mode.
 * @param {unknown} text
 * @returns {string}
 */
export function esc(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * @param {number} fdr
 * @returns {string}
 */
export function fdrBadge(fdr) {
  if (!fdr) return '⚪';
  if (fdr <= 2) return '🟢';
  if (fdr <= 3) return '🟡';
  if (fdr <= 4) return '🟠';
  return '🔴';
}

/**
 * Accessible FDR label combining color + numeric rating (readable without relying on color alone).
 * @param {number} fdr
 * @returns {string}
 */
export function fdrLabel(fdr) {
  if (!fdr) return '⚪ BLANK';
  return `${fdrBadge(fdr)} FDR ${fdr}`;
}

/**
 * Rank medal for top 3 items, numeric otherwise.
 * @param {number} idx
 * @returns {string}
 */
export function rankIcon(idx) {
  if (idx === 0) return '🥇';
  if (idx === 1) return '🥈';
  if (idx === 2) return '🥉';
  return `${idx + 1}.`;
}

/**
 * @param {{ deadline_time?: string } | null | undefined} targetEvent
 * @returns {string}
 */
export function formatDeadline(targetEvent) {
  if (!targetEvent?.deadline_time) return '';
  try {
    const dt = new Date(targetEvent.deadline_time);
    return (
      dt.toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }) + ' WIB'
    );
  } catch {
    return '';
  }
}

/**
 * Blockquote source banner — clean visual separation in both Telegram Dark & Light mode.
 * @param {ManagerAnalysis} analysis
 * @returns {string}
 */
export function formatSourceNote(analysis) {
  const { gwInfo, picksGw, source, activeChip } = analysis;
  if (gwInfo.isSeasonOver) {
    return `<blockquote>🏁 Musim FPL telah selesai (data akhir GW${picksGw}).</blockquote>`;
  }
  if (source === 'live') {
    const chipTxt = activeChip ? ` · Chip aktif: <b>${esc(activeChip)}</b>` : '';
    return `<blockquote>🟢 Sumber: <b>Skuad Live GW${gwInfo.targetGw}</b>${chipTxt}</blockquote>`;
  }
  if (source === 'draft') {
    return `<blockquote>📝 Sumber: <b>Skuad Draft GW${gwInfo.targetGw}</b> · ketik <code>/cleardraft</code> untuk reset</blockquote>`;
  }
  if (picksGw < gwInfo.targetGw) {
    return `<blockquote>ℹ️ Sumber: <b>Skuad terkunci GW${picksGw}</b> — transfer/Wildcard GW${gwInfo.targetGw} baru terbuka setelah deadline. Pakai <code>/draft</code> untuk simulasi skuad barumu.</blockquote>`;
  }
  return `<blockquote>ℹ️ Sumber: <b>Skuad GW${picksGw}</b></blockquote>`;
}

/**
 * Unified Home / Welcome menu card used by both /start and the inline "🏠 Menu" button.
 * @param {{ teamId: number, managerName?: string } | null} saved
 * @returns {string}
 */
export function formatWelcomeMenu(saved) {
  const linkedBlock = saved
    ? `<blockquote>✅ Tim terhubung: <b>${esc(saved.managerName || `ID ${saved.teamId}`)}</b>\n🆔 Team ID: <code>${saved.teamId}</code></blockquote>`
    : '<blockquote>🔗 Belum ada tim terhubung.\nKetik <code>/setteam TEAM_ID</code> untuk analisis skuad pribadi.</blockquote>';

  return [
    '⚽ <b>FPL Predictor &amp; Strategist</b>',
    '<i>Prediksi xP mingguan, compare pemain, optimasi formasi, transfer, dan strategi chips.</i>',
    '',
    linkedBlock,
    '',
    '<b>⚡ Command Cepat</b>',
    '• <code>/gw [GKP|DEF|MID|FWD]</code> — Top pemain GW',
    '• <code>/player &lt;nama&gt;</code> — Detail &amp; jadwal 5 GW',
    '• <code>/compare &lt;A&gt; vs &lt;B&gt;</code> — Head-to-head 2 pemain',
    '• <code>/captain</code> · <code>/diff</code> — Kapten &amp; Differential',
    '• <code>/myteam</code> · <code>/formation</code> · <code>/transfer</code> · <code>/chips</code>',
    '• <code>/draft &lt;15 pemain&gt;</code> — Skuad sebelum deadline',
    '',
    '<i>Tap tombol di bawah untuk navigasi cepat 👇</i>',
  ].join('\n');
}
