import { formatPrice } from '../predictor.js';
import { esc, formatSourceNote } from './shared.js';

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
    `🏟️ <b>${esc(entry.name)}</b> (${esc(managerName)})`,
    `📊 Total Poin: <b>${entry.summary_overall_points}</b> | Rank: <b>${rank}</b> | Bank: <b>${formatPrice(bankTenths)}</b>`,
    `🔮 Analisis untuk <b>GW${gwInfo.targetGw}</b>`,
    formatSourceNote(analysis),
    '',
    `📈 <b>Proyeksi Poin Optimal:</b> <b>${optimization.totalXP} xP</b> (Bench: ${optimization.benchXP} xP)`,
    `📐 Formasi Terbaik: <b>${optimization.formation}</b>${
      optimization.formationChanged
        ? ` (sekarang ${optimization.currentFormation}, ${(optimization.xpGainVsCurrent ?? 0) >= 0 ? '+' : ''}${optimization.xpGainVsCurrent} xP)`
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

/**
 * @param {ManagerAnalysis} analysis
 * @returns {string}
 */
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
        `🔀 Perubahan dari lineup GW lalu (${optimization.currentFormation} → ${optimization.formation}, <b>${(optimization.xpGainVsCurrent ?? 0) >= 0 ? '+' : ''}${optimization.xpGainVsCurrent} xP</b>):`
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
