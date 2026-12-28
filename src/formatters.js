import { formatPrice } from './predictor.js';

export function esc(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function fdrBadge(fdr) {
  if (!fdr) return '⚪';
  if (fdr <= 2) return '🟢';
  if (fdr <= 3) return '🟡';
  if (fdr <= 4) return '🟠';
  return '🔴';
}

function formatDeadline(targetEvent) {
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

  const scheduleLines = p.next5Schedule.map(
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

function formatSourceNote(analysis) {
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

export function formatPlayerComparison(comp) {
  if (comp.error) {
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

  const mark = (valA, valB, higherIsBetter = true) => {
    if (valA === valB) return ['', ''];
    const aWins = higherIsBetter ? valA > valB : valA < valB;
    return aWins ? [' 🏆', ''] : ['', ' 🏆'];
  };

  const [xpA, xpB] = mark(a.xP, b.xP);
  const [xp3A, xp3B] = mark(a.xP3, b.xP3);
  const [formA, formB] = mark(a.form, b.form);
  const [ppgA, ppgB] = mark(a.ppg, b.ppg);
  const [xgiA, xgiB] = mark(a.xGI90, b.xGI90);
  const [valA, valB] = mark(a.valueScore, b.valueScore);
  const [fdrA, fdrB] = mark(a.avgFdrNext3, b.avgFdrNext3, false);

  const sched = (p) =>
    p.next5Schedule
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

export function formatMyTeamOverview(analysis) {
  const { gwInfo, entry, bankTenths, optimization, transfers, chips } = analysis;
  const managerName = `${entry.player_first_name} ${entry.player_last_name}`;
  const rank = entry.summary_overall_rank
    ? `#${Number(entry.summary_overall_rank).toLocaleString('id-ID')}`
    : '-';

  const capText = optimization.captain
    ? `<b>${esc(optimization.captain.webName)}</b> (${optimization.captain.xP} xP)`
    : '-';
  const vcText = optimization.viceCaptain
    ? `<b>${esc(optimization.viceCaptain.webName)}</b> (${optimization.viceCaptain.xP} xP)`
    : '-';

  const lines = [
    `🏟️ <b>${esc(entry.name)}</b> (${esc(managerName)})`,
    `📊 Total Poin: <b>${entry.summary_overall_points}</b> | Rank: <b>${rank}</b> | Bank: <b>${formatPrice(bankTenths)}</b>`,
    `🔮 Analisis untuk <b>GW${gwInfo.targetGw}</b>`,
    formatSourceNote(analysis),
    '',
    `📈 <b>Proyeksi Poin Optimal:</b> <b>${optimization.totalXP} xP</b> (Bench: ${optimization.benchXP} xP)`,
    `📐 Formasi Terbaik: <b>${optimization.formation}</b>${
      optimization.formationChanged
        ? ` (sekarang ${optimization.currentFormation}, ${optimization.xpGainVsCurrent >= 0 ? '+' : ''}${optimization.xpGainVsCurrent} xP)`
        : ' (sudah optimal)'
    }`,
    `©️ Captain: ${capText} | VC: ${vcText}`,
  ];

  const alerts = analysis.squadPlayers.filter((p) => p.playProb < 0.75 || p.isBGW);
  if (alerts.length) {
    lines.push('', '⚠️ <b>Peringatan Skuad:</b>');
    alerts.forEach((p) => {
      const issue = p.isBGW ? 'Blank GW' : p.statusLabel;
      lines.push(`• ${p.statusEmoji} <b>${esc(p.webName)}</b> (${esc(p.teamShort)}) — ${esc(issue)}`);
    });
  } else {
    lines.push('', '✅ Semua pemain di skuad kamu dalam kondisi fit & ada jadwal main!');
  }

  if (transfers) {
    lines.push('', `🔄 <b>Ringkasan Transfer:</b> ${esc(transfers.advice)}`);
  }
  if (chips) {
    lines.push(`⚡ <b>Ringkasan Power-Up:</b> ${esc(chips.summary)}`);
  }

  return lines.join('\n');
}

export function formatFormationRecommendation(analysis) {
  const { gwInfo, entry, optimization } = analysis;
  const lines = [
    `📐 <b>Rekomendasi Formasi & Lineup — GW${gwInfo.targetGw}</b>`,
    `🏟️ Tim: <b>${esc(entry.name)}</b>`,
    formatSourceNote(analysis),
    '',
    `✨ Formasi Optimal: <b>${optimization.formation}</b> → <b>${optimization.totalXP} xP</b>`,
  ];

  if (optimization.currentFormation) {
    if (optimization.moveIn.length > 0) {
      lines.push(
        `🔀 Perubahan dari lineup GW lalu (${optimization.currentFormation} → ${optimization.formation}, <b>${optimization.xpGainVsCurrent >= 0 ? '+' : ''}${optimization.xpGainVsCurrent} xP</b>):`
      );
      optimization.moveIn.forEach((p) =>
        lines.push(`   ⬆️ Masuk XI: <b>${esc(p.webName)}</b> (${p.xP} xP | ${esc(p.fixturesLabel)})`)
      );
      optimization.moveOut.forEach((p) =>
        lines.push(`   ⬇️ Ke Bench: <b>${esc(p.webName)}</b> (${p.xP} xP | ${esc(p.fixturesLabel)})`)
      );
    } else {
      lines.push('✅ Susunan pemain inti kamu sudah sama dengan formasi terbaik!');
    }
  }

  lines.push('', '🟢 <b>Starting XI Terbaik:</b>');
  const posGroups = ['GKP', 'DEF', 'MID', 'FWD'];
  for (const pos of posGroups) {
    const group = optimization.starters.filter((p) => p.position === pos);
    if (!group.length) continue;
    const items = group.map((p) => {
      const badge =
        p.id === optimization.captain?.id
          ? ' (C)'
          : p.id === optimization.viceCaptain?.id
            ? ' (VC)'
            : '';
      return `${p.statusEmoji} <b>${esc(p.webName)}${badge}</b> [${p.xP} xP • ${esc(p.fixturesLabel)}]`;
    });
    lines.push(`<b>${pos}:</b> ${items.join(', ')}`);
  }

  lines.push('', '🪑 <b>Urutan Cadangan (Bench Order):</b>');
  optimization.bench.forEach((p, idx) => {
    const label = idx === 0 && p.positionId === 1 ? 'GKP' : `Sub ${idx === 0 ? 1 : idx}`;
    lines.push(
      `  ${label}. ${p.statusEmoji} ${esc(p.webName)} (${p.position}) — ${p.xP} xP | ${esc(p.fixturesLabel)}`
    );
  });

  return lines.join('\n');
}

export function formatTransferRecommendations(analysis) {
  const { gwInfo, entry, transfers } = analysis;
  const ftDisplay = transfers.isUnlimitedTransfers
    ? '♾️ Unlimited'
    : String(transfers.freeTransfers);

  const lines = [
    `🔄 <b>Rekomendasi Rombak / Transfer — GW${gwInfo.targetGw}</b>`,
    `🏟️ Tim: <b>${esc(entry.name)}</b> | 💰 Bank: <b>${formatPrice(transfers.bankTenths)}</b> | 🎫 FT: <b>${ftDisplay}</b>`,
    formatSourceNote(analysis),
    '',
    `🧭 <b>Saran Utama:</b> ${esc(transfers.advice)}`,
  ];

  if (transfers.topSingleMoves.length) {
    lines.push('', '📌 <b>Opsi Transfer Terbaik (Jual → Beli):</b>');
    transfers.topSingleMoves.slice(0, 4).forEach((m, idx) => {
      lines.push(
        `${idx + 1}. ❌ <b>${esc(m.out.webName)}</b> (${m.out.price}, ${m.out.xP3} xP/3GW)\n` +
          `   ➡️ ✅ <b>${esc(m.in.webName)}</b> (${esc(m.in.teamShort)} • ${m.in.price}, ${m.in.xP3} xP/3GW)\n` +
          `   📈 Gain: <b>+${m.deltaXP3} xP (3GW)</b> | GW${gwInfo.targetGw}: ${m.deltaXP1 >= 0 ? '+' : ''}${m.deltaXP1} xP | Sisa Bank: ${formatPrice(m.remainingBankTenths)}\n` +
          `   📝 Alasan: <i>${esc(m.reasons.join(', '))}</i>`
      );
    });
  } else {
    lines.push('', '✅ Tidak ada transfer mendesak — simpan Free Transfer kamu!');
  }

  if (transfers.bestDoubleMove) {
    const dm = transfers.bestDoubleMove;
    const hitNote = transfers.isUnlimitedTransfers
      ? ' (gratis — chip aktif)'
      : dm.hitCost > 0
        ? ` (sudah dikurangi hit -${dm.hitCost})`
        : ' (gratis pakai 2 FT)';
    lines.push(
      '',
      `🔥 <b>Opsi Rombak 2 Pemain${hitNote}:</b>`,
      `• ${esc(dm.moves[0].out.webName)} (${dm.moves[0].out.price}) ➡️ <b>${esc(dm.moves[0].in.webName)}</b> (${dm.moves[0].in.price})`,
      `• ${esc(dm.moves[1].out.webName)} (${dm.moves[1].out.price}) ➡️ <b>${esc(dm.moves[1].in.webName)}</b> (${dm.moves[1].in.price})`,
      `📈 Net Gain 3GW: <b>${dm.netDeltaXP3 >= 0 ? '+' : ''}${dm.netDeltaXP3} xP</b> | Sisa Bank: ${formatPrice(dm.remainingBankTenths)}`
    );
  }

  lines.push(
    '',
    '<i>*Harga jual diestimasi dari harga pasar saat ini (FPL public API tidak membuka harga beli pribadi). Ketik <code>/transfer 2</code> jika punya 2 Free Transfer.</i>'
  );
  return lines.join('\n');
}

export function formatChipRecommendations(analysis) {
  const { gwInfo, entry, chips } = analysis;
  const lines = [
    `⚡ <b>Rekomendasi Power-Up / Chips — GW${gwInfo.targetGw}</b>`,
    `🏟️ Tim: <b>${esc(entry.name)}</b>`,
    formatSourceNote(analysis),
    '',
    `🎯 <b>${esc(chips.summary)}</b>`,
    '',
  ];

  chips.chips.forEach((c) => {
    const statusIcon = c.activeNow
      ? '🟢 SEDANG AKTIF'
      : !c.available
        ? '☑️ Terpakai'
        : c.recommended
          ? '🔥 REKOMENDASI PAKAI'
          : '⏳ Simpan Dulu';
    lines.push(`<b>${esc(c.name)}</b> — ${statusIcon}\n   <i>${esc(c.reason)}</i>`);
  });

  if (chips.usedChips.length) {
    const usedText = chips.usedChips
      .map((u) => `${u.name} (GW${u.event})`)
      .join(', ');
    lines.push('', `📜 Riwayat chip terpakai: ${esc(usedText)}`);
  }

  return lines.join('\n');
}
