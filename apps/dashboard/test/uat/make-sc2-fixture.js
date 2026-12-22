// SC2 UAT fixture. FULLY SYNTHETIC: made-up leagues, players, clubs, sets, stats and gold /50 numbers on real city
// coordinates. Covers all three classes, all three market chips, and the gaps the loader must survive.
// Usage: node test/uat/make-sc2-fixture.js [out.json]   (default: test/uat/fixtures/sc2-classes.json, committed)
//   then SCOUT_FIXTURE=$PWD/test/uat/fixtures/sc2-classes.json next dev --port 3100; node test/uat/sc2.uat.js
const fs = require('fs');
const path = require('path');
const out = process.argv[2] || path.join(__dirname, 'fixtures/sc2-classes.json');
let n = 0;
const P = (name, cls, city, lat, lng, rating, extra = {}) => {
  n += 1;
  return {
    rank: 1, player: `Synthetic ${name}`, age: 17 + (n % 6), ...(cls ? { class: cls } : {}), club: `Synthetic ${city} FC`, city, lat, lng,
    cards: [{ set: 'Synthetic Chrome', season: cls === 'third' ? '2023-24' : cls === 'second' ? '2024-25' : '2025-26', card_number: String(n) }],
    stats: { apps: 10 + (n % 8), starts: 6 + (n % 8), goals: n % 6, assists: n % 4, rating },
    games: [
      { date: '2026-12-20', opponent: 'Synthetic Opponent A', score: '2-1', rating: 7.4, minutes: 90, goals: 1, assists: 0, highlight_url: `https://example.com/synthetic-highlight-${n}` },
      { date: '2026-12-13', opponent: 'Synthetic Opponent B', score: '0-0', rating: 6.6, minutes: 71, goals: 0, assists: 0, highlight_url: null },
    ],
    ebay: [{ label: 'Gold /50', url: `https://www.ebay.com/sch/i.html?_nkw=synthetic+${n}+gold+50` }, { label: 'Numbered parallels', url: `https://www.ebay.com/sch/i.html?_nkw=synthetic+${n}+numbered` }],
    source_url: `https://example.com/synthetic-player-${n}`,
    ...extra,
  };
};
const M = (gold50, sales, read, more = {}) => ({ market: { gold50, n: sales, asOf: '2026-12-22', read, ...more } });
const data = {
  updated: '2026-12-22',
  leagues: [
    { league: 'Synthetic League North', country: 'Germany', players: [
      // rookies: six, so the sixth is cut from the list and the globe
      P('Rookie Cheap', 'rookie', 'Dortmund', 51.5136, 7.4653, 7.9, M(18, 6, 'cheap')),
      P('Rookie In Line', 'rookie', 'Leipzig', 51.3397, 12.3731, 7.6, M(42.5, 3, 'in_line')),
      P('Rookie Expensive', 'rookie', 'Munich', 48.1351, 11.582, 7.4, M(1250, 1, 'expensive')),
      P('Rookie No Sales', 'rookie', 'Hamburg', 53.5511, 9.9937, 7.2, M(null, 0, null)),
      P('Rookie No Market Key', 'rookie', 'Bremen', 53.0793, 8.8017, 7.0),
      P('Rookie Sixth Not Listed', 'rookie', 'Rostock', 54.0924, 12.0991, 6.1, M(9, 2, 'cheap')),
      // second year
      P('Second Cheap', 'second', 'Dortmund', 51.5136, 7.4653, 8.1, M(27, 9, 'cheap')),
      P('Second Expensive', 'second', 'Stuttgart', 48.7758, 9.1829, 7.3, M(310, 4, 'expensive')),
      P('Second Read Missing', 'second', 'Cologne', 50.9375, 6.9603, 6.9, M(55, 5, null)),
      // third year
      P('Third In Line', 'third', 'Berlin', 52.52, 13.405, 7.8, M(96, 12, 'in_line')),
      P('Third Bad Market', 'third', 'Frankfurt', 50.1109, 8.6821, 7.1, M(-5, 4, 'cheap', { price: 999, max_bid: 888 })),
    ] },
    { league: 'Synthetic League Rookies Only', country: 'Portugal', players: [
      P('Lisbon Rookie No Class Key', null, 'Lisbon', 38.7223, -9.1393, 7.7, M(64, 7, 'in_line')),
      P('Porto Rookie', 'rookie', 'Porto', 41.1579, -8.6291, null),
    ] },
    { league: 'Synthetic League Far Away', country: 'Japan', players: [
      P('Tokyo Second', 'second', 'Tokyo', 35.6762, 139.6503, 7.5, M(15.5, 2, 'cheap')),
      P('Sydney Third', 'third', 'Sydney', -33.8688, 151.2093, 7.9, M(2400, 3, 'expensive')),
      P('Sao Paulo Third', 'third', 'Sao Paulo', -23.5505, -46.6333, 7.0),
      // market dates the loader must refuse (file is dated 2026-12-22): 21 days old, in the future, missing
      P('Osaka Second Stale Date', 'second', 'Osaka', 34.6937, 135.5023, 6.8, M(33, 5, 'cheap', { asOf: '2026-12-01' })),
      P('Seoul Second Future Date', 'second', 'Seoul', 37.5665, 126.978, 6.7, M(44, 5, 'expensive', { asOf: '2026-12-30' })),
      P('Busan Third No Date', 'third', 'Busan', 35.1796, 129.0756, 6.5, M(66, 5, 'in_line', { asOf: undefined })),
    ] },
    { league: 'Synthetic League Empty', country: 'Nowhere', players: [] },
  ],
};
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(data, null, 1) + '\n');
console.log(`wrote ${out}: ${data.leagues.length} leagues, ${n} players`);
