import test from 'node:test';
import assert from 'node:assert/strict';
import {
  esc,
  formatCaptainPicks,
  formatChipRecommendations,
  formatDifferentials,
  formatFormationRecommendation,
  formatMyTeamOverview,
  formatPlayerComparison,
  formatPlayerDetail,
  formatTopPredictions,
  formatTransferRecommendations,
} from '../src/formatters.js';

function samplePlayer(overrides = {}) {
  return {
    id: 1,
    webName: 'Haaland',
    fullName: 'Erling Haaland',
    teamShort: 'MCI',
    teamName: 'Man City',
    positionId: 4,
    position: 'FWD',
    price: '£15.0m',
    ownership: 75.2,
    form: 8.5,
    ppg: 7.4,
    totalPoints: 120,
    minutes: 1400,
    xGI90: 0.92,
    xG90: 0.80,
    xA90: 0.12,
    ictIndex: 180.5,
    news: '',
    statusEmoji: '🟢',
    statusLabel: 'Fit',
    playProb: 1.0,
    nailedness: 0.98,
    fixturesLabel: 'SOU(H)',
    isDGW: false,
    isBGW: false,
    avgFdr: 2,
    avgFdrNext3: 2.3,
    xP: 8.1,
    xP3: 22.4,
    valueScore: 0.54,
    next5Schedule: [
      { gw: 18, labels: ['SOU(H)'], avgFdr: 2, count: 1 },
      { gw: 19, labels: ['EVE(A)'], avgFdr: 3, count: 1 },
      { gw: 20, labels: ['IPS(H)'], avgFdr: 2, count: 1 },
    ],
    ...overrides,
  };
}

test('esc escapes HTML special characters to prevent Telegram HTML injection', () => {
  assert.equal(esc('<script>&"test"</script>'), '&lt;script&gt;&amp;"test"&lt;/script&gt;');
  assert.equal(esc(null), '');
});

test('formatTopPredictions handles normal list, DGW badge, empty state, and isSeasonOver', () => {
  const out = formatTopPredictions({
    gwInfo: { targetGw: 18, targetEvent: { deadline_time: '2026-12-29T18:00:00Z' }, isSeasonOver: false },
    position: 'MID',
    players: [samplePlayer({ webName: 'Salah', isDGW: true, fixturesLabel: 'SOU(H), EVE(A)' })],
  });
  assert.match(out, /GW18 \(MID\)/);
  assert.match(out, /🔥DGW/);
  assert.match(out, /WIB/);

  const empty = formatTopPredictions({
    gwInfo: { targetGw: 38, targetEvent: null, isSeasonOver: true },
    position: 'ALL',
    players: [],
  });
  assert.match(empty, /Musim FPL telah selesai/);
  assert.match(empty, /Belum ada data pemain/);
});

test('formatPlayerDetail formats player stats, verdicts, extra matches, and not-found state', () => {
  const notFound = formatPlayerDetail({ gwInfo: { targetGw: 18 }, matches: [] });
  assert.match(notFound, /Pemain tidak ditemukan/);

  const capPlayer = samplePlayer({ xP: 8.5, news: 'Minor knock <test>' });
  const other = samplePlayer({ id: 2, webName: 'Haaland Jr', teamShort: 'LEE' });
  const detail = formatPlayerDetail({ gwInfo: { targetGw: 18 }, matches: [capPlayer, other] });
  assert.match(detail, /WAJIB PUNYA \/ KANDIDAT CAPTAIN/);
  assert.match(detail, /&lt;test&gt;/);
  assert.match(detail, /Hasil pencarian lain: Haaland Jr \(LEE\)/);

  const injured = formatPlayerDetail({
    gwInfo: { targetGw: 18 },
    matches: [samplePlayer({ playProb: 0, xP: 0, xP3: 0 })],
  });
  assert.match(injured, /JUAL \/ CADANGKAN/);
});

test('formatCaptainPicks and formatDifferentials render expected sections', () => {
  const p1 = samplePlayer({ webName: 'Haaland', xP: 8.0 });
  const p2 = samplePlayer({ id: 2, webName: 'O.Dango', ownership: 4.5, xP: 6.2 });
  const capText = formatCaptainPicks({ gwInfo: { targetGw: 18 }, mainPicks: [p1], diffPicks: [p2] });
  assert.match(capText, /👑 <b>Haaland<\/b>/);
  assert.match(capText, /Differential Captain/);
  assert.match(capText, /O\.Dango/);

  const diffText = formatDifferentials({ gwInfo: { targetGw: 18 }, players: [p2] });
  assert.match(diffText, /Ownership &lt; 10%/);
  assert.match(diffText, /O\.Dango/);
});

test('formatPlayerComparison formats H2H winners, missing player, and samePlayer', () => {
  const same = formatPlayerComparison({
    gwInfo: { targetGw: 18 },
    error: true,
    samePlayer: samplePlayer(),
  });
  assert.match(same, /pemain yang sama/);

  const missing = formatPlayerComparison({
    gwInfo: { targetGw: 18 },
    error: true,
    missingA: 'UnknownGuy',
    missingB: null,
  });
  assert.match(missing, /Pemain tidak ditemukan: <b>UnknownGuy<\/b>/);

  const a = samplePlayer({ id: 1, webName: 'Haaland', xP: 8.1, xP3: 22.4, form: 8.5, ppg: 7.4, valueScore: 0.54 });
  const b = samplePlayer({ id: 2, webName: 'Wirtz', teamShort: 'LIV', position: 'MID', price: '£8.1m', xP: 6.0, xP3: 18.0, form: 7.0, ppg: 7.8, valueScore: 0.74 });
  const h2h = formatPlayerComparison({
    gwInfo: { targetGw: 18 },
    error: false,
    a,
    b,
    gwWinner: a,
    horizonWinner: a,
    valueWinner: b,
    overallWinner: a,
  });
  assert.match(h2h, /<pre>/);
  assert.match(h2h, /Form\s+★8\.5 │ 7/);
  assert.match(h2h, /PPG\s+7\.4 │ 7\.8★/);
  assert.match(h2h, /Pilihan Overall:<\/b> <b>Haaland<\/b>/);
  assert.match(h2h, /FDR 2\.3/);
});

test('team formatters display source notes, null-safe captain, Wildcard unlimited FT, and active chip', () => {
  const starter = samplePlayer();
  const analysis = {
    gwInfo: { targetGw: 18, isSeasonOver: false },
    picksGw: 18,
    source: 'live',
    activeChip: 'wildcard',
    entry: {
      name: 'FDE <FC>',
      player_first_name: 'Filza',
      player_last_name: 'V',
      summary_overall_points: 1000,
      summary_overall_rank: 500000,
    },
    bankTenths: 15,
    squadPlayers: [starter],
    optimization: {
      formation: '3-5-2',
      currentFormation: '4-4-2',
      formationChanged: true,
      xpGainVsCurrent: 3.5,
      totalXP: 68.5,
      benchXP: 8.0,
      captain: null, // test null-safety
      viceCaptain: null,
      starters: [starter],
      bench: [samplePlayer({ id: 2, webName: 'Dubravka', positionId: 1, position: 'GKP', xP: 1.0 })],
      moveIn: [starter],
      moveOut: [],
    },
    transfers: {
      bankTenths: 15,
      freeTransfers: 1,
      isUnlimitedTransfers: true,
      topSingleMoves: [],
      bestDoubleMove: null,
      advice: 'Wildcard aktif!',
    },
    chips: {
      summary: 'Chip Wildcard sedang AKTIF di GW18',
      usedChips: [{ name: 'bboost', event: 1 }],
      chips: [
        { name: 'Wildcard (Paruh 1)', available: true, activeNow: true, recommended: false, reason: 'Sedang aktif!' },
      ],
    },
  };

  const overview = formatMyTeamOverview(analysis);
  assert.match(overview, /FDE &lt;FC&gt;/);
  assert.match(overview, /<blockquote>.*Skuad Live GW18.*wildcard.*<\/blockquote>/);
  assert.match(overview, /Captain: -/);
  assert.match(overview, /Vice-Captain: -/);

  const formation = formatFormationRecommendation(analysis);
  assert.match(formation, /Skuad Live GW18/);
  assert.match(formation, /Masuk XI: <b>Haaland<\/b>/);
  assert.match(formation, /🎯 FWD/);

  const transfer = formatTransferRecommendations(analysis);
  assert.match(transfer, /♾️ Unlimited/);

  const chips = formatChipRecommendations(analysis);
  assert.match(chips, /🟢 AKTIF/);
  assert.match(chips, /bboost \(GW1\)/);
});
