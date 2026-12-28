export function createMockBootstrap({ targetGw = 17 } = {}) {
  const events = [
    { id: targetGw - 1, finished: true, is_current: true, is_next: false, deadline_time: '2026-12-19T11:00:00Z' },
    { id: targetGw, finished: false, is_current: false, is_next: true, deadline_time: '2026-12-26T11:00:00Z' },
    { id: targetGw + 1, finished: false, is_current: false, is_next: false, deadline_time: '2026-12-30T18:00:00Z' },
    { id: targetGw + 2, finished: false, is_current: false, is_next: false, deadline_time: '2027-01-03T11:00:00Z' },
  ];

  const teams = [
    { id: 1, short_name: 'ARS', name: 'Arsenal' },
    { id: 2, short_name: 'BHA', name: 'Brighton' },
    { id: 3, short_name: 'MCI', name: 'Man City' },
    { id: 4, short_name: 'LIV', name: 'Liverpool' },
    { id: 5, short_name: 'NEW', name: 'Newcastle' },
    { id: 6, short_name: 'LEE', name: 'Leeds' },
    { id: 7, short_name: 'IPS', name: 'Ipswich' },
    { id: 8, short_name: 'FUL', name: 'Fulham' },
    { id: 9, short_name: 'TOT', name: 'Spurs' },
    { id: 10, short_name: 'CHE', name: 'Chelsea' },
  ];

  const el = (id, web_name, first_name, second_name, team, element_type, now_cost, extra = {}) => ({
    id,
    web_name,
    first_name,
    second_name,
    team,
    element_type,
    now_cost,
    selected_by_percent: '15.0',
    form: '5.5',
    points_per_game: '5.0',
    total_points: 75,
    minutes: 1350,
    starts: 15,
    expected_goals_per_90: '0.25',
    expected_assists_per_90: '0.20',
    expected_goal_involvements_per_90: '0.45',
    expected_goals_conceded_per_90: '1.10',
    saves_per_90: element_type === 1 ? '3.50' : '0.00',
    bonus: 10,
    ict_index: '95.0',
    ep_next: '5.5',
    status: 'a',
    chance_of_playing_next_round: 100,
    news: '',
    ...extra,
  });

  const elements = [
    // GKPs (1..3)
    el(1, 'Verbruggen', 'Bart', 'Verbruggen', 2, 1, 50, { form: '5.8', ep_next: '5.6' }),
    el(2, 'Dubravka', 'Martin', 'Dubravka', 9, 1, 40, { form: '1.0', minutes: 90, starts: 1, ep_next: '1.0' }),
    el(3, 'Raya', 'David', 'Raya', 1, 1, 60, { form: '3.5', ep_next: '3.8' }),
    // DEFs (4..10)
    el(4, 'Gabriel', 'Gabriel', 'Magalhaes', 1, 2, 62, { form: '5.2', ep_next: '5.0' }),
    el(5, 'Muharemović', 'Tarik', 'Muharemović', 6, 2, 48, { form: '4.5', ep_next: '4.5' }),
    el(6, 'De Cuyper', 'Maxim', 'De Cuyper', 2, 2, 58, { form: '6.0', ep_next: '6.1', selected_by_percent: '40.0' }),
    el(7, "O'Shea", 'Dara', "O'Shea", 7, 2, 42, { form: '2.5', ep_next: '2.5' }),
    el(8, 'Bogle', 'Jayden', 'Bogle', 6, 2, 45, { form: '4.8', ep_next: '4.7', selected_by_percent: '6.0' }),
    el(9, 'Silva', 'Antonee', 'Silva', 8, 2, 46, { form: '4.0', ep_next: '4.2' }),
    el(10, 'InjuredDef', 'Broken', 'Def', 10, 2, 55, { status: 'i', chance_of_playing_next_round: 0, form: '0.0', ep_next: '0.0' }),
    // MIDs (11..17)
    el(11, 'Ødegaard', 'Martin', 'Ødegaard', 1, 3, 85, { form: '5.5', ep_next: '5.4' }),
    el(12, 'Rogers', 'Morgan', 'Rogers', 10, 3, 60, { form: '4.8', ep_next: '4.8' }),
    el(13, 'Wirtz', 'Florian', 'Wirtz', 4, 3, 82, { form: '7.0', ep_next: '6.5', selected_by_percent: '30.0', expected_goals_per_90: '0.45', expected_assists_per_90: '0.35', expected_goal_involvements_per_90: '0.80' }),
    el(14, 'Barnes', 'Harvey', 'Barnes', 5, 3, 66, { form: '8.0', ep_next: '7.2', selected_by_percent: '12.0', expected_goals_per_90: '0.50', expected_assists_per_90: '0.25', expected_goal_involvements_per_90: '0.75' }),
    el(15, 'Groß', 'Pascal', 'Groß', 2, 3, 65, { form: '5.6', ep_next: '5.5', selected_by_percent: '8.0' }),
    el(16, 'Silva', 'Bernardo', 'Silva', 3, 3, 72, { form: '5.2', ep_next: '5.3', selected_by_percent: '9.0' }),
    el(17, 'DiffMid', 'Hidden', 'Gem', 8, 3, 55, { form: '7.2', ep_next: '6.8', selected_by_percent: '3.5', expected_goals_per_90: '0.45', expected_assists_per_90: '0.30', expected_goal_involvements_per_90: '0.75' }),
    // FWDs (18..21)
    el(18, 'Haaland', 'Erling', 'Haaland', 3, 4, 155, { form: '8.8', ep_next: '8.0', selected_by_percent: '78.0', expected_goals_per_90: '0.85', expected_assists_per_90: '0.10', expected_goal_involvements_per_90: '0.95' }),
    el(19, 'Calvert-Lewin', 'Dominic', 'Calvert-Lewin', 6, 4, 62, { form: '6.0', ep_next: '5.8', selected_by_percent: '9.5' }),
    el(20, 'Kusi-Asare', 'Jonah', 'Kusi-Asare', 8, 4, 44, { form: '0.5', minutes: 45, starts: 0, ep_next: '0.6', selected_by_percent: '1.0' }),
    el(21, 'Isak', 'Alexander', 'Isak', 5, 4, 88, { form: '7.5', ep_next: '7.0', selected_by_percent: '25.0', expected_goals_per_90: '0.65', expected_assists_per_90: '0.15', expected_goal_involvements_per_90: '0.80' }),
  ];

  return { events, teams, elements };
}

export function createMockFixtures({ targetGw = 17 } = {}) {
  const fx = [];
  for (let gw = targetGw; gw <= targetGw + 3; gw++) {
    fx.push(
      { event: gw, team_h: 1, team_a: 7, team_h_difficulty: 2, team_a_difficulty: 4, kickoff_time: '2026-12-26T15:00:00Z' },
      { event: gw, team_h: 2, team_a: 8, team_h_difficulty: 2, team_a_difficulty: 3, kickoff_time: '2026-12-26T15:00:00Z' },
      { event: gw, team_h: 3, team_a: 5, team_h_difficulty: 3, team_a_difficulty: 4, kickoff_time: '2026-12-26T15:00:00Z' },
      { event: gw, team_h: 4, team_a: 6, team_h_difficulty: 2, team_a_difficulty: 4, kickoff_time: '2026-12-26T15:00:00Z' },
      { event: gw, team_h: 9, team_a: 10, team_h_difficulty: 3, team_a_difficulty: 3, kickoff_time: '2026-12-26T15:00:00Z' }
    );
  }
  return fx;
}

// 15 valid players: 2 GKP (3,2), 5 DEF (4,5,6,7,10), 5 MID (11,12,13,14,15), 3 FWD (18,19,20)
export const PUBLIC_SQUAD_IDS = [3, 4, 5, 6, 7, 11, 12, 13, 14, 18, 19, 2, 10, 15, 20];
// Updated Wildcard squad: Verbruggen(1) & Bogle(8) in for Raya(3) & InjuredDef(10)
export const WILDCARD_SQUAD_IDS = [1, 4, 5, 6, 11, 12, 13, 14, 15, 18, 19, 2, 7, 8, 20];

export function createMockFetch({ targetGw = 17, forceStatus = null } = {}) {
  const bootstrap = createMockBootstrap({ targetGw });
  const fixtures = createMockFixtures({ targetGw });
  const hitUrls = [];

  const mockFetch = async (url) => {
    hitUrls.push(String(url));
    if (forceStatus) {
      return { ok: false, status: forceStatus, async json() { return {}; } };
    }

    const ok = (body) => ({ ok: true, status: 200, async json() { return body; } });

    if (url.endsWith('/bootstrap-static/')) return ok(bootstrap);
    if (url.endsWith('/fixtures/')) return ok(fixtures);
    if (url.endsWith('/entry/100/')) {
      return ok({
        id: 100,
        name: 'FDE',
        player_first_name: 'Filza',
        player_last_name: 'V',
        summary_overall_points: 969,
        summary_overall_rank: 1127986,
        current_event: targetGw - 1,
        last_deadline_bank: 10,
        last_deadline_value: 1010,
      });
    }
    if (url.endsWith('/entry/100/history/')) {
      return ok({
        chips: [{ name: 'bboost', event: 1 }],
        current: [],
      });
    }
    if (url.endsWith(`/entry/100/event/${targetGw - 1}/picks/`)) {
      return ok({
        picks: PUBLIC_SQUAD_IDS.map((element, idx) => ({
          element,
          position: idx + 1,
          multiplier: idx === 9 ? 2 : idx < 11 ? 1 : 0,
          is_captain: idx === 9,
          is_vice_captain: idx === 7,
        })),
        entry_history: { bank: 10 },
      });
    }
    if (url.endsWith('/my-team/100/')) {
      return ok({
        picks: WILDCARD_SQUAD_IDS.map((element, idx) => ({
          element,
          position: idx + 1,
          multiplier: idx === 9 ? 2 : idx < 11 ? 1 : 0,
          is_captain: idx === 9,
          is_vice_captain: idx === 7,
        })),
        transfers: { bank: 20, limit: null, value: 1015 },
        chips: [{ name: 'wildcard', status_for_entry: 'active' }],
      });
    }

    return { ok: false, status: 404, async json() { return {}; } };
  };

  return { mockFetch, hitUrls };
}
