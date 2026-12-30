import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAllPredictions,
  buildTeamFixtureMap,
  buildTeamStrengthModel,
  findPlayersByQuery,
  formatPrice,
  getStatusMeta,
  normalizeName,
  poissonCleanSheetProb,
  poissonGoalsConcededPenalty,
  poissonPmf,
  poissonTailProb,
  predictMatchGoals,
  shrinkPer90,
} from '../src/predictor.js';

function makeRawElement(overrides) {
  return {
    id: 1,
    web_name: 'Saka',
    first_name: 'Bukayo',
    second_name: 'Saka',
    team: 1,
    element_type: 3,
    now_cost: 100,
    selected_by_percent: '35.0',
    form: '6.5',
    points_per_game: '6.0',
    total_points: 90,
    minutes: 1350,
    starts: 15,
    expected_goals_per_90: '0.45',
    expected_assists_per_90: '0.35',
    expected_goal_involvements_per_90: '0.80',
    expected_goals_conceded_per_90: '0.90',
    saves_per_90: '0.00',
    bonus: 12,
    ict_index: '140.5',
    ep_next: '6.5',
    status: 'a',
    chance_of_playing_next_round: 100,
    news: '',
    ...overrides,
  };
}

test('formatPrice formats tenths cleanly', () => {
  assert.equal(formatPrice(100), '£10.0m');
  assert.equal(formatPrice(45), '£4.5m');
  assert.equal(formatPrice(159), '£15.9m');
});

test('getStatusMeta maps all FPL player availability statuses', () => {
  assert.deepEqual(getStatusMeta({ status: 'a', chance_of_playing_next_round: null }), {
    emoji: '🟢',
    label: 'Fit',
    playProb: 1.0,
  });
  assert.deepEqual(getStatusMeta({ status: 'd', chance_of_playing_next_round: 75 }), {
    emoji: '🟡',
    label: 'Ragu (75%)',
    playProb: 0.75,
  });
  assert.deepEqual(getStatusMeta({ status: 'd', chance_of_playing_next_round: null }), {
    emoji: '🟡',
    label: 'Ragu (50%)',
    playProb: 0.5,
  });
  assert.equal(getStatusMeta({ status: 'i', chance_of_playing_next_round: 0 }).playProb, 0);
  assert.equal(getStatusMeta({ status: 's', chance_of_playing_next_round: 0 }).label, 'Skorsing');
  assert.equal(getStatusMeta({ status: 'u', chance_of_playing_next_round: 0 }).label, 'Tidak Tersedia');
  assert.equal(getStatusMeta({ status: 'n', chance_of_playing_next_round: 0 }).playProb, 0);
});

test('buildTeamFixtureMap tracks Home/Away, DGW, BGW, and skips unscheduled fixtures', () => {
  const teamsById = new Map([
    [1, { id: 1, short_name: 'ARS', name: 'Arsenal' }],
    [2, { id: 2, short_name: 'SOU', name: 'Southampton' }],
    [3, { id: 3, short_name: 'MCI', name: 'Man City' }],
  ]);

  const fixtures = [
    { event: 20, team_h: 1, team_a: 2, team_h_difficulty: 2, team_a_difficulty: 4, kickoff_time: '2026-01-01T15:00:00Z' },
    { event: 20, team_h: 1, team_a: 3, team_h_difficulty: 4, team_a_difficulty: 4, kickoff_time: '2026-01-04T15:00:00Z' },
    { event: null, team_h: 2, team_a: 3, team_h_difficulty: 5, team_a_difficulty: 2, kickoff_time: null }, // postponed
  ];

  const map = buildTeamFixtureMap(fixtures, teamsById);
  assert.equal(map.get(1).get(20).length, 2); // Arsenal DGW
  assert.equal(map.get(1).get(20)[0].label, 'SOU(H)');
  assert.equal(map.get(2).get(20)[0].label, 'ARS(A)');
  assert.equal(map.get(2).get(21), undefined); // BGW in GW21
});

test('buildAllPredictions accurately scores DGW, BGW, injured, doubtful recovery, FDR ordering, xGC90=0, and GW38 cap', () => {
  const bootstrap = {
    events: Array.from({ length: 15 }, (_, i) => ({ id: i + 1, finished: true })),
    teams: [
      { id: 1, short_name: 'ARS', name: 'Arsenal' },
      { id: 2, short_name: 'MCI', name: 'Man City' },
      { id: 3, short_name: 'SOU', name: 'Southampton' },
      { id: 4, short_name: 'LIV', name: 'Liverpool' },
    ],
    elements: [
      makeRawElement({ id: 1, web_name: 'EasyHome', team: 1 }),
      makeRawElement({ id: 2, web_name: 'HardAway', team: 2 }),
      makeRawElement({ id: 3, web_name: 'BlankGuy', team: 3 }),
      makeRawElement({ id: 4, web_name: 'DoubleGuy', team: 4 }),
      makeRawElement({ id: 5, web_name: 'InjuredGuy', team: 1, status: 'i', chance_of_playing_next_round: 0 }),
      makeRawElement({ id: 6, web_name: 'DoubtGuy', team: 1, status: 'd', chance_of_playing_next_round: 50 }),
      makeRawElement({ id: 7, web_name: 'ZeroXgcDef', team: 1, element_type: 2, expected_goals_conceded_per_90: '0.00', minutes: 900 }),
    ],
  };

  const fixtures = [
    // GW16: Team 1 has FDR 1 Home; Team 2 has FDR 5 Away; Team 3 has BLANK; Team 4 has DGW!
    { event: 16, team_h: 1, team_a: 2, team_h_difficulty: 1, team_a_difficulty: 5 },
    { event: 16, team_h: 4, team_a: 1, team_h_difficulty: 2, team_a_difficulty: 3 },
    { event: 16, team_h: 4, team_a: 2, team_h_difficulty: 2, team_a_difficulty: 4 },
    // GW17 & GW18 for everyone
    { event: 17, team_h: 1, team_a: 3, team_h_difficulty: 2, team_a_difficulty: 4 },
    { event: 18, team_h: 1, team_a: 4, team_h_difficulty: 3, team_a_difficulty: 3 },
  ];

  // Note: Team 1 actually got 2 fixtures above (1 vs 2 and 4 vs 1), so let's inspect exact DGW/BGW/status behavior:
  const { byId } = buildAllPredictions(bootstrap, fixtures, 16);

  assert.equal(byId.get(3).isBGW, true);
  assert.equal(byId.get(3).xP, 0);
  assert.equal(byId.get(4).isDGW, true);
  assert.equal(byId.get(4).fixturesCount, 2);
  assert.equal(byId.get(5).xP, 0);
  assert.equal(byId.get(5).xP3, 0);

  // Doubtful player has lower GW1 xP than fit twin, and recovers slightly in GW+1/+2
  assert.ok(byId.get(6).xP < byId.get(1).xP);
  assert.ok(byId.get(6).xP3 > byId.get(6).xP);

  // Zero xGC defender with 900 mins keeps valid numeric xP (no NaN)
  assert.ok(byId.get(7).xP > 0);
  assert.equal(Number.isNaN(byId.get(7).xP), false);

  // GW37 target -> next5Schedule caps at GW38 (only GW37 & GW38)
  const late = buildAllPredictions(bootstrap, fixtures, 37);
  assert.equal(late.byId.get(1).next5Schedule.length, 2);
  assert.deepEqual(
    late.byId.get(1).next5Schedule.map((s) => s.gw),
    [37, 38]
  );

  // Separate FDR 1 Home vs FDR 5 Away clean comparison
  const fdrFx = [
    { event: 20, team_h: 1, team_a: 2, team_h_difficulty: 1, team_a_difficulty: 5 },
  ];
  const fdrRes = buildAllPredictions(bootstrap, fdrFx, 20);
  assert.ok(fdrRes.byId.get(1).xP > fdrRes.byId.get(2).xP);
});

test('buildAllPredictions pre-season (completedGws === 0) handles zero-minute players safely', () => {
  const bootstrap = {
    events: [{ id: 1, finished: false, is_next: true }],
    teams: [
      { id: 1, short_name: 'ARS', name: 'Arsenal' },
      { id: 2, short_name: 'WOL', name: 'Wolves' },
    ],
    elements: [
      makeRawElement({ id: 1, minutes: 0, starts: 0, form: '0.0', points_per_game: '0.0', ep_next: '5.5' }),
    ],
  };
  const fixtures = [{ event: 1, team_h: 1, team_a: 2, team_h_difficulty: 2, team_a_difficulty: 4 }];
  const { byId } = buildAllPredictions(bootstrap, fixtures, 1);
  assert.ok(byId.get(1).xP > 4.0);
  assert.ok(byId.get(1).nailedness > 0.5);
});

test('normalizeName & findPlayersByQuery handle empty queries and club-only queries', () => {
  const pool = [
    { id: 1, webName: 'Ødegaard', fullName: 'Martin Ødegaard', teamShort: 'ARS', xP: 6.2, ownership: 20 },
    { id: 2, webName: 'Saka', fullName: 'Bukayo Saka', teamShort: 'ARS', xP: 7.5, ownership: 35 },
  ];

  assert.equal(normalizeName(null), '');
  assert.deepEqual(findPlayersByQuery(pool, '   '), []);
  // Searching by team code returns club players sorted by xP
  const ars = findPlayersByQuery(pool, 'ARS');
  assert.equal(ars.length, 2);
  assert.equal(ars[0].webName, 'Saka');
});

test('Poisson math utilities compute exact CS prob, conceded penalty, and DefCon tail probabilities', () => {
  // P(X=0 | lambda=1) = e^-1 ≈ 0.3679
  assert.ok(Math.abs(poissonCleanSheetProb(1) - Math.exp(-1)) < 1e-6);
  assert.equal(poissonCleanSheetProb(0), 1);
  assert.ok(Math.abs(poissonPmf(1.5, 2) - ((1.5 ** 2) * Math.exp(-1.5)) / 2) < 1e-6);

  // Conceding 2.5 expected goals incurs much higher penalty than 0.6
  assert.ok(poissonGoalsConcededPenalty(2.5) > poissonGoalsConcededPenalty(0.6));
  assert.equal(poissonGoalsConcededPenalty(0), 0);

  // DefCon tail prob: lambda=12 hits threshold=10 far more often than lambda=4
  assert.ok(poissonTailProb(12, 10) > 0.70);
  assert.ok(poissonTailProb(4, 10) < 0.02);
});

test('shrinkPer90 shrinks tiny-sample flukes strongly while preserving proven 1500-min rates', () => {
  // 90-min fluke with 1.0 xG90 shrinks heavily toward 0.20 prior
  const fluke = shrinkPer90(1.0, 90, 0.20);
  // 1500-min proven star with 0.80 xG90 stays close to 0.80
  const proven = shrinkPer90(0.80, 1500, 0.20);
  assert.ok(fluke < 0.50);
  assert.ok(proven > 0.70);
  assert.ok(proven > fluke);
});

test('buildTeamStrengthModel & predictMatchGoals learn venue strength from finished fixtures', () => {
  const teams = [
    { id: 1, short_name: 'MCI', name: 'Man City' },
    { id: 2, short_name: 'SOU', name: 'Southampton' },
  ];
  // 12 finished matches where MCI scores 3 at home and concedes 0; SOU concedes 3 away
  const finishedFx = Array.from({ length: 12 }, (_, i) => ({
    event: i + 1,
    finished: true,
    team_h: 1,
    team_a: 2,
    team_h_score: 3,
    team_a_score: 0,
    team_h_difficulty: 3,
    team_a_difficulty: 3,
  }));

  const model = buildTeamStrengthModel(teams, [], finishedFx, 15);
  const match = predictMatchGoals(model, 1, 2, 3, 3);
  // Even with identical FDR=3, data-driven model sees MCI(H) >> SOU(A)
  assert.ok(match.homeLambda > match.awayLambda + 0.8);
});

test('buildAllPredictions v2 rewards DefCon defenders and penalizes high yellow/red card players', () => {
  const bootstrap = {
    events: Array.from({ length: 15 }, (_, i) => ({ id: i + 1, finished: true })),
    teams: [
      { id: 1, short_name: 'ARS', name: 'Arsenal' },
      { id: 2, short_name: 'EVE', name: 'Everton' },
    ],
    elements: [
      makeRawElement({
        id: 1,
        web_name: 'DefConHero',
        team: 1,
        element_type: 2,
        defensive_contribution_per_90: 11.5,
        yellow_cards: 1,
        red_cards: 0,
      }),
      makeRawElement({
        id: 2,
        web_name: 'CardMagnet',
        team: 1,
        element_type: 2,
        defensive_contribution_per_90: 3.0,
        yellow_cards: 10,
        red_cards: 1,
      }),
    ],
  };
  const fixtures = [{ event: 16, team_h: 1, team_a: 2, team_h_difficulty: 3, team_a_difficulty: 3 }];
  const { byId } = buildAllPredictions(bootstrap, fixtures, 16);

  const hero = byId.get(1);
  const magnet = byId.get(2);
  assert.ok(hero.breakdown.defConPts > 0.8);
  assert.ok(magnet.breakdown.cardPts > hero.breakdown.cardPts);
  assert.ok(hero.xP > magnet.xP);
});
