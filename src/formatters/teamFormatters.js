import { formatPrice } from '../predictor.js';
import { esc, fdrBadge, formatSourceNote } from './shared.js';

/**
 * @typedef {import('../types.js').ManagerAnalysis} ManagerAnalysis
 */

/**
 * @param {ManagerAnalysis} analysis
 * @returns {string}
 */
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
    `🏟️ <b>${esc(entry.name)}</b> · <i>${esc(managerName)}</i>`,
    `📊 <b>${entry.summary_overall_points} pts</b> · Rank <b>${rank}</b> · 💰 <b>${formatPrice(bankTenths)}</b>`,
    formatSourceNote(analysis),
    '',
    `<b>🔮 Ringkasan GW${gwInfo.targetGw}</b>`,
    `• Proyeksi Optimal: <b>${optimization.totalXP} xP</b> <i>(Bench ${optimization.benchXP} xP)</i>`,
    `• Formasi: <b>${optimization.formation}</b>${
      optimization.formationChanged
        ? ` <i>(dari ${optimization.currentFormation}, ${(optimization.xpGainVsCurrent ?? 0) >= 0 ? '+' : ''}${optimization.xpGainVsCurrent} xP)</i>`
        : ' <i>(sudah optimal)</i>'
    }`,
    `• Captain: ${capText}`,
    `• Vice-Captain: ${vcText}`,
  ];

  const alerts = analysis.squadPlayers.filter((p) => p.playProb < 0.75 || p.isBGW);
  if (alerts.length) {
    const alertItems = alerts.map((p) => {
      const issue = p.isBGW ? 'Blank GW' : p.statusLabel;
      return `• ${p.statusEmoji} <b>${esc(p.webName)}</b> (${esc(p.teamShort)}) — ${esc(issue)}`;
    });
    lines.push('', `<blockquote>⚠️ <b>Peringatan Skuad (${alerts.length})</b>\n${alertItems.join('\n')}</blockquote>`);
  } else {
    lines.push('', '✅ Semua pemain skuad fit &amp; punya jadwal main!');
  }

  const summaryBlock = [];
  if (transfers) summaryBlock.push(`🔄 <b>Transfer:</b> ${esc(transfers.advice)}`);
  if (chips) summaryBlock.push(`⚡ <b>Chips:</b> ${esc(chips.summary)}`);
  if (summaryBlock.length) {
    lines.push('', `<blockquote>${summaryBlock.join('\n')}</blockquote>`);
  }

  return lines.join('\n');
}

/**
 * Mobile-friendly vertical pitch card (one player per line, zero awkward mid-name wraps).
 * @param {ManagerAnalysis} analysis
 * @returns {string}
 */
export function formatFormationRecommendation(analysis) {
  const { gwInfo, entry, optimization } = analysis;
  const lines = [
    `📐 <b>Formasi &amp; Lineup — GW${gwInfo.targetGw}</b>`,
    `🏟️ <b>${esc(entry.name)}</b> · Formasi <b>${optimization.formation}</b> · <b>${optimization.totalXP} xP</b>`,
    formatSourceNote(analysis),
  ];

  if (optimization.currentFormation) {
    if (optimization.moveIn.length > 0) {
      const diffLines = [
        `🔀 <b>Saran Perubahan (${optimization.currentFormation} → ${optimization.formation}, ${(optimization.xpGainVsCurrent ?? 0) >= 0 ? '+' : ''}${optimization.xpGainVsCurrent} xP)</b>`,
        ...optimization.moveIn.map(
          (p) => `⬆️ Masuk XI: <b>${esc(p.webName)}</b> (${p.xP} xP · ${esc(p.fixturesLabel)})`
        ),
        ...optimization.moveOut.map(
          (p) => `⬇️ Ke Bench: <b>${esc(p.webName)}</b> (${p.xP} xP · ${esc(p.fixturesLabel)})`
        ),
      ];
      lines.push('', `<blockquote>${diffLines.join('\n')}</blockquote>`);
    } else {
      lines.push('', '✅ <i>Susunan pemain inti kamu sudah optimal!</i>');
    }
  }

  lines.push('', '<b>🟢 Starting XI Terbaik</b>');
  const posMeta = [
    { code: 'GKP', label: '🧤 GKP' },
    { code: 'DEF', label: '🛡️ DEF' },
    { code: 'MID', label: '⚙️ MID' },
    { code: 'FWD', label: '🎯 FWD' },
  ];

  for (const { code, label } of posMeta) {
    const group = optimization.starters.filter((p) => p.position === code);
    if (!group.length) continue;
    lines.push(`<b>${label}</b>`);
    for (const p of group) {
      const badge =
        p.id === optimization.captain?.id
          ? ' <b>(C)</b>'
          : p.id === optimization.viceCaptain?.id
            ? ' <b>(VC)</b>'
            : '';
      lines.push(
        `  ${p.statusEmoji} <b>${esc(p.webName)}</b>${badge} · <b>${p.xP} xP</b> · ${fdrBadge(p.avgFdr)} ${esc(p.fixturesLabel)}`
      );
    }
  }

  lines.push('', `<b>🪑 Urutan Cadangan</b> <i>(Total ${optimization.benchXP} xP)</i>`);
  optimization.bench.forEach((p, idx) => {
    const slot = idx === 0 && p.positionId === 1 ? 'GKP' : `Sub ${idx === 0 ? 1 : idx}`;
    lines.push(
      `  ${slot}. ${p.statusEmoji} ${esc(p.webName)} (${p.position}) · ${p.xP} xP · ${esc(p.fixturesLabel)}`
    );
  });

  return lines.join('\n');
}

/**
 * @param {ManagerAnalysis} analysis
 * @returns {string}
 */
export function formatTransferRecommendations(analysis) {
  const { gwInfo, entry, transfers } = analysis;
  if (!transfers) {
    return 'ℹ️ Data rekomendasi transfer tidak tersedia.';
  }
  const ftDisplay = transfers.isUnlimitedTransfers
    ? '♾️ Unlimited'
    : String(transfers.freeTransfers);

  const lines = [
    `🔄 <b>Rekomendasi Transfer — GW${gwInfo.targetGw}</b>`,
    `🏟️ <b>${esc(entry.name)}</b> · 💰 <b>${formatPrice(transfers.bankTenths)}</b> · 🎫 FT: <b>${ftDisplay}</b>`,
    formatSourceNote(analysis),
    '',
    `<blockquote>🧭 <b>Saran Utama:</b> ${esc(transfers.advice)}</blockquote>`,
  ];

  if (transfers.topSingleMoves.length) {
    lines.push('', '<b>📌 Opsi Transfer Terbaik</b>');
    transfers.topSingleMoves.slice(0, 4).forEach((m, idx) => {
      lines.push(
        `${idx + 1}. ❌ <b>${esc(m.out.webName)}</b> (${m.out.price} · ${m.out.xP3} xP/3GW)\n` +
          `   ➡️ ✅ <b>${esc(m.in.webName)}</b> (${esc(m.in.teamShort)} · ${m.in.price} · ${m.in.xP3} xP/3GW)\n` +
          `   📈 <b>+${m.deltaXP3} xP (3GW)</b> · GW${gwInfo.targetGw} ${m.deltaXP1 >= 0 ? '+' : ''}${m.deltaXP1} · Bank ${formatPrice(m.remainingBankTenths)}\n` +
          `   <i>Alasan: ${esc(m.reasons.join(', '))}</i>`
      );
    });
  } else {
    lines.push('', '✅ Tidak ada transfer mendesak — simpan Free Transfer kamu!');
  }

  if (transfers.bestDoubleMove) {
    const dm = transfers.bestDoubleMove;
    const hitNote = transfers.isUnlimitedTransfers
      ? 'gratis — chip aktif'
      : dm.hitCost > 0
        ? `net setelah hit -${dm.hitCost}`
        : 'gratis pakai 2 FT';
    lines.push(
      '',
      '<blockquote>' +
        `🔥 <b>Opsi Rombak 2 Pemain (${hitNote})</b>\n` +
        `• ${esc(dm.moves[0].out.webName)} (${dm.moves[0].out.price}) ➡️ <b>${esc(dm.moves[0].in.webName)}</b> (${dm.moves[0].in.price})\n` +
        `• ${esc(dm.moves[1].out.webName)} (${dm.moves[1].out.price}) ➡️ <b>${esc(dm.moves[1].in.webName)}</b> (${dm.moves[1].in.price})\n` +
        `📈 Net 3GW: <b>${dm.netDeltaXP3 >= 0 ? '+' : ''}${dm.netDeltaXP3} xP</b> · Sisa Bank ${formatPrice(dm.remainingBankTenths)}` +
        '</blockquote>'
    );
  }

  lines.push(
    '',
    '<i>*Harga jual diestimasi dari harga pasar. Punya 2 FT? Ketik <code>/transfer 2</code>.</i>'
  );
  return lines.join('\n');
}

/**
 * @param {ManagerAnalysis} analysis
 * @returns {string}
 */
export function formatChipRecommendations(analysis) {
  const { gwInfo, entry, chips } = analysis;
  if (!chips) {
    return 'ℹ️ Data rekomendasi chips tidak tersedia.';
  }
  const lines = [
    `⚡ <b>Power-Up &amp; Chips — GW${gwInfo.targetGw}</b>`,
    `🏟️ <b>${esc(entry.name)}</b>`,
    formatSourceNote(analysis),
    '',
    `<blockquote>🎯 <b>${esc(chips.summary)}</b></blockquote>`,
    '',
  ];

  chips.chips.forEach((c) => {
    const statusIcon = c.activeNow
      ? '🟢 AKTIF'
      : !c.available
        ? '☑️ Terpakai'
        : c.recommended
          ? '🔥 REKOMENDASI'
          : '⏳ Simpan';
    lines.push(`<b>${esc(c.name)}</b> · ${statusIcon}\n<i>${esc(c.reason)}</i>`);
  });

  if (chips.usedChips.length) {
    const usedText = chips.usedChips
      .map((u) => `${u.name} (GW${u.event})`)
      .join(', ');
    lines.push('', `📜 <i>Terpakai: ${esc(usedText)}</i>`);
  }

  return lines.join('\n');
}
