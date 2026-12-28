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
 * @param {ManagerAnalysis} analysis
 * @returns {string}
 */
export function formatSourceNote(analysis) {
  const { gwInfo, picksGw, source, activeChip } = analysis;
  if (gwInfo.isSeasonOver) {
    return `🏁 <i>Musim FPL telah selesai (data akhir GW${picksGw}).</i>`;
  }
  if (source === 'live') {
    const chipTxt = activeChip ? ` • Chip aktif: ${activeChip}` : '';
    return `🟢 <i>Sumber: Skuad Live GW${gwInfo.targetGw}${esc(chipTxt)}</i>`;
  }
  if (source === 'draft') {
    return `📝 <i>Sumber: Skuad Draft GW${gwInfo.targetGw} (ketik /cleardraft untuk kembali ke data FPL)</i>`;
  }
  if (picksGw < gwInfo.targetGw) {
    return `ℹ️ <i>Sumber: Skuad terkunci GW${picksGw} — transfer/Wildcard GW${gwInfo.targetGw} disembunyikan FPL API sampai deadline. Pakai /draft untuk analisis skuad barumu sekarang.</i>`;
  }
  return `ℹ️ <i>Sumber: Skuad GW${picksGw}</i>`;
}
