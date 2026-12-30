import { esc, fdrBadge, fdrLabel, formatDeadline, rankIcon } from './shared.js';

/**
 * @typedef {import('../types.js').GameweekInfo} GameweekInfo
 * @typedef {import('../types.js').PlayerPrediction} PlayerPrediction
 */

/**
 * Truncate & pad a string cleanly for narrow mobile <pre> tables.
 * @param {string} str
 * @param {number} width
 * @param {'left' | 'right'} [align]
 * @returns {string}
 */
function cell(str, width, align = 'left') {
  const s = str.length > width ? `${str.slice(0, width - 1)}…` : str;
  return align === 'right' ? s.padStart(width, ' ') : s.padEnd(width, ' ');
}

/**
 * @param {{ gwInfo: GameweekInfo, position: string, players: PlayerPrediction[] }} params
 * @returns {string}
 */
export function formatTopPredictions({ gwInfo, position, players }) {
  const posLabel = position === 'ALL' ? 'Semua Posisi' : position;
  const deadline = formatDeadline(gwInfo.targetEvent);
  const banner = gwInfo.isSeasonOver
    ? '<blockquote>🏁 Musim FPL telah selesai — menampilkan statistik akhir GW terakhir.</blockquote>'
    : deadline
      ? `<blockquote>⏰ Deadline GW${gwInfo.targetGw}: <b>${esc(deadline)}</b></blockquote>`
      : '';

  const lines = [
    `⚽ <b>Top Prediksi — GW${gwInfo.targetGw} (${esc(posLabel)})</b>`,
    banner,
    '',
  ].filter((l, idx) => idx !== 1 || Boolean(l));

  if (!players.length) {
    lines.push('Belum ada data pemain tersedia untuk filter ini.');
    return lines.join('\n');
  }

  players.forEach((p, idx) => {
    const dgwTag = p.isDGW ? ' 🔥DGW' : '';
    const statusTag = p.playProb < 1 ? ` · ${esc(p.statusLabel)}` : '';
    lines.push(
      `${rankIcon(idx)} <b>${esc(p.webName)}</b> · ${esc(p.teamShort)} ${p.position} · ${p.price}${dgwTag}\n` +
        `    <b>${p.xP} xP</b> (3GW ${p.xP3}) · ${fdrBadge(p.avgFdr)} ${esc(p.fixturesLabel)} · Form ${p.form}${statusTag}`
    );
  });

  lines.push('', '<i>💡 Detail pemain: <code>/player nama</code> · Bandingkan: <code>/compare A vs B</code></i>');
  return lines.join('\n');
}

/**
 * @param {{ gwInfo: GameweekInfo, matches: PlayerPrediction[] }} params
 * @returns {string}
 */
export function formatPlayerDetail({ gwInfo, matches }) {
  if (!matches.length) {
    return (
      '❌ <b>Pemain tidak ditemukan</b>\n' +
      'Coba ketik nama belakang atau tambah kode klub:\n' +
      '<code>/player Salah</code> · <code>/player Gabriel ARS</code>'
    );
  }

  const p = matches[0];
  let verdict = '⚖️ HOLD / Pantau';
  if (p.playProb === 0 || p.isBGW) verdict = '🔴 JUAL / CADANGKAN';
  else if (p.xP >= 7.0) verdict = '🔥 WAJIB PUNYA / KANDIDAT CAPTAIN';
  else if (p.xP3 >= 15.0) verdict = '🟢 LAYAK BELI / HOLD KUAT';
  else if (p.xP3 < 8.0) verdict = '🟡 PERTIMBANGKAN JUAL';

  const scheduleLines = (p.next5Schedule || []).map(
    (s) =>
      `• <b>GW${s.gw}</b>  ${fdrBadge(s.avgFdr)} ${esc(s.labels.join(', '))} <i>(${s.count ? `FDR ${s.avgFdr}` : 'BLANK'})</i>${s.count >= 2 ? ' 🔥DGW' : ''}`
  );

  const bd = p.breakdown;
  const breakdownLine = bd
    ? `• Model xP: Min <b>${bd.minPts}</b> · Atk <b>${bd.attackPts}</b> · CS/Def <b>${bd.csPts}</b>` +
      `${bd.defConPts > 0 ? ` · DefCon <b>${bd.defConPts}</b>` : ''}` +
      ` · Bonus <b>${bd.bonusPts}</b> · Card <b>-${bd.cardPts}</b>`
    : null;
  const extraBadges = [
    p.isPenTaker ? '⚽ Penalti #1' : '',
    bd && p.positionId <= 2 ? `🧤 CS ${Math.round(bd.csProb * 100)}%` : '',
    p.defCon90 && p.positionId >= 2 ? `🛡️ DefCon/90: ${p.defCon90}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const lines = [
    `🔎 <b>${esc(p.fullName)}</b>`,
    `${esc(p.teamName)} · ${p.position} · <b>${p.price}</b> · Own ${p.ownership}%`,
    `${p.statusEmoji} Status: <b>${esc(p.statusLabel)}</b>${extraBadges ? ` · ${extraBadges}` : ''}${p.news ? `\n<i>${esc(p.news)}</i>` : ''}`,
    '',
    `<blockquote>🎯 <b>GW${gwInfo.targetGw}: ${p.xP} xP</b>  |  📆 <b>3 GW: ${p.xP3} xP</b>\n🧭 Verdict: <b>${verdict}</b></blockquote>`,
    '',
    '<b>📊 Statistik Utama</b>',
    `• Form: <b>${p.form}</b> · PPG: <b>${p.ppg}</b> · Total: <b>${p.totalPoints} pts</b>`,
    `• xGI/90: <b>${p.xGI90}</b> <i>(xG ${p.xG90}, xA ${p.xA90})</i> · ICT: <b>${p.ictIndex}</b>`,
    `• Menit: <b>${p.minutes}'</b> · xMins: <b>${p.xMins ?? Math.round(p.nailedness * 90)}'</b> <i>(Nailed ${Math.round(p.nailedness * 100)}%)</i>`,
    ...(breakdownLine ? [breakdownLine] : []),
    '',
    '<b>📅 Jadwal 5 GW ke Depan</b>',
    ...scheduleLines,
  ];

  if (matches.length > 1) {
    const others = matches
      .slice(1)
      .map((m) => `${esc(m.webName)} (${esc(m.teamShort)})`)
      .join(', ');
    lines.push('', `<i>Hasil pencarian lain: ${others}</i>`);
  }

  return lines.join('\n');
}

/**
 * @param {{ gwInfo: GameweekInfo, mainPicks: PlayerPrediction[], diffPicks: PlayerPrediction[] }} params
 * @returns {string}
 */
export function formatCaptainPicks({ gwInfo, mainPicks, diffPicks }) {
  const lines = [
    `©️ <b>Rekomendasi Captain — GW${gwInfo.targetGw}</b>`,
    '',
    '<b>🏆 Pilihan Utama (Aman &amp; Ceiling Tinggi)</b>',
  ];

  mainPicks.forEach((p, idx) => {
    const tag = idx === 0 ? '👑' : rankIcon(idx);
    lines.push(
      `${tag} <b>${esc(p.webName)}</b> · ${esc(p.teamShort)} · ${p.price}${p.isDGW ? ' 🔥DGW' : ''}\n` +
        `    <b>${p.xP} xP</b> (2x = ${(p.xP * 2).toFixed(1)}) · ${fdrBadge(p.avgFdr)} ${esc(p.fixturesLabel)} · Own ${p.ownership}%`
    );
  });

  if (diffPicks.length) {
    const diffLines = diffPicks.map(
      (p) =>
        `• <b>${esc(p.webName)}</b> (${esc(p.teamShort)}) — <b>${p.xP} xP</b> · ${esc(p.fixturesLabel)} · Own ${p.ownership}%`
    );
    lines.push(
      '',
      `<blockquote>🎯 <b>Opsi Differential Captain (Own &lt; 15%)</b>\n${diffLines.join('\n')}</blockquote>`
    );
  }

  return lines.join('\n');
}

/**
 * @param {{ gwInfo: GameweekInfo, players: PlayerPrediction[] }} params
 * @returns {string}
 */
export function formatDifferentials({ gwInfo, players }) {
  const lines = [
    `💎 <b>Pemain Differential — GW${gwInfo.targetGw}</b>`,
    '<blockquote>Ownership &lt; 10% &amp; menit main terjaga — cocok buat ngejar poin di mini-league.</blockquote>',
    '',
  ];

  players.forEach((p, idx) => {
    lines.push(
      `${rankIcon(idx)} <b>${esc(p.webName)}</b> · ${esc(p.teamShort)} ${p.position} · ${p.price}\n` +
        `    <b>${p.xP} xP</b> (3GW ${p.xP3}) · ${fdrBadge(p.avgFdr)} ${esc(p.fixturesLabel)} · Own ${p.ownership}%`
    );
  });

  return lines.join('\n');
}

/**
 * @param {{
 *   gwInfo: GameweekInfo,
 *   error: boolean,
 *   samePlayer?: PlayerPrediction,
 *   missingA?: string | null,
 *   missingB?: string | null,
 *   a?: PlayerPrediction,
 *   b?: PlayerPrediction,
 *   gwWinner?: PlayerPrediction | null,
 *   horizonWinner?: PlayerPrediction | null,
 *   valueWinner?: PlayerPrediction | null,
 *   overallWinner?: PlayerPrediction | null
 * }} comp
 * @returns {string}
 */
export function formatPlayerComparison(comp) {
  if (comp.error || !comp.a || !comp.b) {
    if (comp.samePlayer) {
      return (
        `ℹ️ Kedua input mengarah ke pemain yang sama: <b>${esc(comp.samePlayer.webName)}</b> (${esc(comp.samePlayer.teamShort)}).\n` +
        'Jika nama belakangnya sama, tambahkan kode klub: <code>/compare Silva MCI vs Silva FUL</code>.'
      );
    }
    const missing = [comp.missingA, comp.missingB]
      .filter(Boolean)
      .map((m) => `<b>${esc(m)}</b>`);
    return (
      `❌ Pemain tidak ditemukan: ${missing.join(', ')}.\n` +
      'Contoh: <code>/compare Haaland vs Wirtz</code> atau <code>/compare Silva MCI vs Silva FUL</code>'
    );
  }

  const { gwInfo, a, b, gwWinner, horizonWinner, valueWinner, overallWinner } = comp;

  /**
   * @param {string} label
   * @param {string} valA
   * @param {string} valB
   * @param {number} numA
   * @param {number} numB
   * @param {boolean} [higherIsBetter]
   * @param {boolean} [showWinner]
   */
  const row = (label, valA, valB, numA, numB, higherIsBetter = true, showWinner = true) => {
    const aWin = showWinner && numA !== numB && (higherIsBetter ? numA > numB : numA < numB);
    const bWin = showWinner && numA !== numB && (higherIsBetter ? numB > numA : numB < numA);
    const colA = cell(`${aWin ? '★' : ' '}${valA}`, 10, 'right');
    const colB = cell(`${valB}${bWin ? '★' : ' '}`, 10, 'left');
    return `${cell(label, 10)} ${colA} │ ${colB}`;
  };

  const headerLine = `${cell('Metrik', 10)} ${cell(a.webName, 10, 'right')} │ ${cell(b.webName, 10, 'left')}`;
  const divider = '───────────┼──────────┼──────────';

  const tableRows = [
    headerLine,
    divider,
    row(`GW${gwInfo.targetGw} xP`, `${a.xP}`, `${b.xP}`, a.xP, b.xP),
    row('3-GW xP', `${a.xP3}`, `${b.xP3}`, a.xP3, b.xP3),
    row('Form', `${a.form}`, `${b.form}`, a.form, b.form),
    row('PPG', `${a.ppg ?? 0}`, `${b.ppg ?? 0}`, a.ppg ?? 0, b.ppg ?? 0),
    row('xGI/90', `${a.xGI90 ?? 0}`, `${b.xGI90 ?? 0}`, a.xGI90 ?? 0, b.xGI90 ?? 0),
    row('xP / £m', `${a.valueScore ?? 0}`, `${b.valueScore ?? 0}`, a.valueScore ?? 0, b.valueScore ?? 0),
    row('Avg FDR', `${a.avgFdrNext3}`, `${b.avgFdrNext3}`, a.avgFdrNext3, b.avgFdrNext3, false),
    row('Nailed', `${Math.round(a.nailedness * 100)}%`, `${Math.round(b.nailedness * 100)}%`, a.nailedness, b.nailedness),
    row('Own %', `${a.ownership}%`, `${b.ownership}%`, a.ownership, b.ownership, true, false),
  ];

  /** @param {PlayerPrediction} p */
  const sched = (p) =>
    (p.next5Schedule || [])
      .slice(0, 3)
      .map((s) => `${fdrBadge(s.avgFdr)}${esc(s.labels.join('/'))}`)
      .join(' · ');

  const lines = [
    `⚔️ <b>Compare — GW${gwInfo.targetGw}</b>`,
    `${a.statusEmoji} <b>${esc(a.webName)}</b> (${esc(a.teamShort)} ${a.position} · ${a.price})`,
    `🆚 ${b.statusEmoji} <b>${esc(b.webName)}</b> (${esc(b.teamShort)} ${b.position} · ${b.price})`,
    '',
    `<pre>${esc(tableRows.join('\n'))}</pre>`,
    `<i>★ = unggul pada metrik tersebut</i>`,
    '',
    '<b>📅 Jadwal 3 GW</b>',
    `• <b>${esc(a.webName)}:</b> ${sched(a)} (${fdrLabel(a.avgFdrNext3)})`,
    `• <b>${esc(b.webName)}:</b> ${sched(b)} (${fdrLabel(b.avgFdrNext3)})`,
    '',
    '<blockquote>' +
      `🏆 <b>Pilihan Overall:</b> ${overallWinner ? `<b>${esc(overallWinner.webName)}</b>` : 'Imbang — pilih sesuai budget &amp; struktur tim'}\n` +
      `• GW${gwInfo.targetGw}: ${gwWinner ? `<b>${esc(gwWinner.webName)}</b> (+${Math.abs(a.xP - b.xP).toFixed(2)} xP)` : 'Seimbang'}\n` +
      `• 3 GW: ${horizonWinner ? `<b>${esc(horizonWinner.webName)}</b> (+${Math.abs(a.xP3 - b.xP3).toFixed(2)} xP)` : 'Seimbang'}\n` +
      `• Value: ${valueWinner ? `<b>${esc(valueWinner.webName)}</b> (${valueWinner.price})` : 'Seimbang'}` +
      '</blockquote>',
  ];

  return lines.join('\n');
}
