import { esc, fdrBadge, formatDeadline } from './shared.js';

/**
 * @typedef {import('../types.js').GameweekInfo} GameweekInfo
 * @typedef {import('../types.js').PlayerPrediction} PlayerPrediction
 */

/**
 * @param {{ gwInfo: GameweekInfo, position: string, players: PlayerPrediction[] }} params
 * @returns {string}
 */
export function formatTopPredictions({ gwInfo, position, players }) {
  const posLabel = position === 'ALL' ? 'Semua Posisi' : position;
  const deadline = formatDeadline(gwInfo.targetEvent);
  const lines = [
    `⚽ <b>Prediksi Top Pemain — GW${gwInfo.targetGw} (${esc(posLabel)})</b>`,
    gwInfo.isSeasonOver
      ? '🏁 <i>Musim FPL telah selesai — menampilkan statistik akhir GW terakhir.</i>'
      : deadline
        ? `⏰ Deadline: ${esc(deadline)}`
        : '',
    '',
  ];

  if (!players.length) {
    lines.push('Belum ada data pemain tersedia untuk filter ini.');
    return lines.filter(Boolean).join('\n');
  }

  players.forEach((p, idx) => {
    const dgwTag = p.isDGW ? ' 🔥DGW' : '';
    lines.push(
      `${idx + 1}. ${p.statusEmoji} <b>${esc(p.webName)}</b> (${esc(p.teamShort)} • ${p.position} • ${p.price})${dgwTag}\n` +
        `   📊 <b>${p.xP} xP</b> (3GW: ${p.xP3}) | ${fdrBadge(p.avgFdr)} ${esc(p.fixturesLabel)} | Form: ${p.form}`
    );
  });

  lines.push('', '💡 Ketik <code>/player nama</code> untuk detail lengkap pemain.');
  return lines.join('\n');
}

/**
 * @param {{ gwInfo: GameweekInfo, matches: PlayerPrediction[] }} params
 * @returns {string}
 */
export function formatPlayerDetail({ gwInfo, matches }) {
  if (!matches.length) {
    return '❌ Pemain tidak ditemukan. Coba ketik nama belakangnya, contoh: <code>/player Salah</code> atau <code>/player Gabriel ARS</code>.';
  }

  const p = matches[0];
  let verdict = 'HOLD / Pantau';
  if (p.playProb === 0 || p.isBGW) verdict = '🔴 JUAL / CADANGKAN';
  else if (p.xP >= 7.0) verdict = '🔥 WAJIB PUNYA / KANDIDAT CAPTAIN';
  else if (p.xP3 >= 15.0) verdict = '🟢 LAYAK BELI / HOLD KUAT';
  else if (p.xP3 < 8.0) verdict = '🟡 PERTIMBANGKAN JUAL';

  const scheduleLines = (p.next5Schedule || []).map(
    (s) =>
      `  • GW${s.gw}: ${fdrBadge(s.avgFdr)} ${esc(s.labels.join(', '))}${s.count >= 2 ? ' 🔥DGW' : ''}`
  );

  const lines = [
    `🔎 <b>Analisis Pemain — GW${gwInfo.targetGw}</b>`,
    `<b>${esc(p.fullName)}</b> (${esc(p.teamName)} • ${p.position})`,
    `${p.statusEmoji} Status: <b>${esc(p.statusLabel)}</b>${p.news ? ` — <i>${esc(p.news)}</i>` : ''}`,
    '',
    `💰 Harga: <b>${p.price}</b> | 👥 Ownership: <b>${p.ownership}%</b>`,
    `🎯 Prediksi GW${gwInfo.targetGw}: <b>${p.xP} xP</b> | 3 GW ke depan: <b>${p.xP3} xP</b>`,
    `📈 Form: <b>${p.form}</b> | PPG: <b>${p.ppg}</b> | Total Poin: <b>${p.totalPoints}</b>`,
    `⚡ xGI/90: <b>${p.xGI90}</b> (xG: ${p.xG90}, xA: ${p.xA90}) | ICT: <b>${p.ictIndex}</b>`,
    `⏱️ Menit: <b>${p.minutes}'</b> (Nailed: ${Math.round(p.nailedness * 100)}%)`,
    '',
    `📅 <b>Jadwal 5 GW ke Depan:</b>`,
    ...scheduleLines,
    '',
    `🧭 <b>Verdict:</b> ${verdict}`,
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
    '🏆 <b>Pilihan Utama (Aman & Ceiling Tinggi):</b>',
  ];

  mainPicks.forEach((p, idx) => {
    const tag = idx === 0 ? '👑' : idx === 1 ? '🥈' : `${idx + 1}.`;
    lines.push(
      `${tag} <b>${esc(p.webName)}</b> (${esc(p.teamShort)} • ${p.price})${p.isDGW ? ' 🔥DGW' : ''}\n` +
        `   📊 <b>${p.xP} xP</b> (2x = ${(p.xP * 2).toFixed(1)}) | ${fdrBadge(p.avgFdr)} ${esc(p.fixturesLabel)} | Own: ${p.ownership}%`
    );
  });

  if (diffPicks.length) {
    lines.push('', '🎯 <b>Opsi Differential Captain (Own &lt; 15%):</b>');
    diffPicks.forEach((p) => {
      lines.push(
        `• <b>${esc(p.webName)}</b> (${esc(p.teamShort)}) — <b>${p.xP} xP</b> | ${esc(p.fixturesLabel)} | Own: ${p.ownership}%`
      );
    });
  }

  return lines.join('\n');
}

/**
 * @param {{ gwInfo: GameweekInfo, players: PlayerPrediction[] }} params
 * @returns {string}
 */
export function formatDifferentials({ gwInfo, players }) {
  const lines = [
    `💎 <b>Pemain Differential — GW${gwInfo.targetGw} (Ownership &lt; 10%)</b>`,
    '<i>Cocok buat ngejar poin di mini-league!</i>',
    '',
  ];

  players.forEach((p, idx) => {
    lines.push(
      `${idx + 1}. <b>${esc(p.webName)}</b> (${esc(p.teamShort)} • ${p.position} • ${p.price})\n` +
        `   📊 <b>${p.xP} xP</b> (3GW: ${p.xP3}) | ${fdrBadge(p.avgFdr)} ${esc(p.fixturesLabel)} | Own: ${p.ownership}%`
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
        'Jika ada pemain dengan nama belakang sama, tambahkan kode klub, contoh: <code>/compare Silva MCI vs Silva FUL</code>.'
      );
    }
    const missing = [comp.missingA, comp.missingB]
      .filter(Boolean)
      .map((m) => `<b>${esc(m)}</b>`);
    return (
      `❌ Pemain tidak ditemukan: ${missing.join(', ')}.\n` +
      'Contoh pemakaian: <code>/compare Haaland vs Salah</code> atau <code>/compare Wirtz, Barnes</code>'
    );
  }

  const { gwInfo, a, b, gwWinner, horizonWinner, valueWinner, overallWinner } = comp;

  /**
   * @param {number} valA
   * @param {number} valB
   * @param {boolean} [higherIsBetter]
   * @returns {[string, string]}
   */
  const mark = (valA, valB, higherIsBetter = true) => {
    if (valA === valB) return ['', ''];
    const aWins = higherIsBetter ? valA > valB : valA < valB;
    return aWins ? [' 🏆', ''] : ['', ' 🏆'];
  };

  const [xpA, xpB] = mark(a.xP, b.xP);
  const [xp3A, xp3B] = mark(a.xP3, b.xP3);
  const [formA, formB] = mark(a.form, b.form);
  const [ppgA, ppgB] = mark(a.ppg ?? 0, b.ppg ?? 0);
  const [xgiA, xgiB] = mark(a.xGI90 ?? 0, b.xGI90 ?? 0);
  const [valA, valB] = mark(a.valueScore ?? 0, b.valueScore ?? 0);
  const [fdrA, fdrB] = mark(a.avgFdrNext3, b.avgFdrNext3, false);

  /** @param {PlayerPrediction} p */
  const sched = (p) =>
    (p.next5Schedule || [])
      .slice(0, 3)
      .map((s) => `${fdrBadge(s.avgFdr)}${esc(s.labels.join('/'))}`)
      .join(' • ');

  const lines = [
    `⚔️ <b>Compare Pemain — GW${gwInfo.targetGw}</b>`,
    `${a.statusEmoji} <b>${esc(a.webName)}</b> (${esc(a.teamShort)} • ${a.position} • ${a.price})  🆚  ${b.statusEmoji} <b>${esc(b.webName)}</b> (${esc(b.teamShort)} • ${b.position} • ${b.price})`,
    '',
    `🎯 <b>Prediksi GW${gwInfo.targetGw}:</b> ${a.xP} xP${xpA}  vs  ${b.xP} xP${xpB}`,
    `📆 <b>Prediksi 3 GW:</b> ${a.xP3} xP${xp3A}  vs  ${b.xP3} xP${xp3B}`,
    `📈 <b>Form:</b> ${a.form}${formA}  vs  ${b.form}${formB}`,
    `📊 <b>PPG:</b> ${a.ppg}${ppgA}  vs  ${b.ppg}${ppgB}`,
    `⚡ <b>xGI/90:</b> ${a.xGI90}${xgiA}  vs  ${b.xGI90}${xgiB}`,
    `💎 <b>Value (xP/£m):</b> ${a.valueScore}${valA}  vs  ${b.valueScore}${valB}`,
    `👥 <b>Ownership:</b> ${a.ownership}%  vs  ${b.ownership}%`,
    `⏱️ <b>Nailedness:</b> ${Math.round(a.nailedness * 100)}%  vs  ${Math.round(b.nailedness * 100)}%`,
    `🗓️ <b>Avg FDR 3GW:</b> ${a.avgFdrNext3}${fdrA}  vs  ${b.avgFdrNext3}${fdrB}`,
    '',
    `📅 <b>Jadwal 3 GW (${esc(a.webName)}):</b> ${sched(a)}`,
    `📅 <b>Jadwal 3 GW (${esc(b.webName)}):</b> ${sched(b)}`,
    '',
    '🧭 <b>Kesimpulan:</b>',
    `• GW${gwInfo.targetGw} ini: ${gwWinner ? `<b>${esc(gwWinner.webName)}</b> unggul (+${Math.abs(a.xP - b.xP).toFixed(2)} xP)` : 'Seimbang'}`,
    `• Jangka 3 GW: ${horizonWinner ? `<b>${esc(horizonWinner.webName)}</b> unggul (+${Math.abs(a.xP3 - b.xP3).toFixed(2)} xP)` : 'Seimbang'}`,
    `• Value terbaik: ${valueWinner ? `<b>${esc(valueWinner.webName)}</b> (${valueWinner.price})` : 'Seimbang'}`,
    `🏆 <b>Pilihan Overall:</b> ${overallWinner ? `<b>${esc(overallWinner.webName)}</b>` : 'Sangat tipis / imbang — pilih sesuai budget & struktur tim'}`,
  ];

  return lines.join('\n');
}
