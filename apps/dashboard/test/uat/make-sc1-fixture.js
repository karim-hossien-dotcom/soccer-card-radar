// SC1 UAT volume fixture. FULLY SYNTHETIC: made-up leagues, players, clubs, sets and stats on real city coordinates.
// Shape of the real file at its expected size: 10 leagues, up to 5 rookies each (one league has 7 to prove the top-5
// cut), long names everywhere, two clubs sharing a city, one rookie with no coordinates, one bad game date, 12 games.
// Usage: node test/uat/make-sc1-fixture.js /path/sc1.json   then   SCOUT_FIXTURE=/path/sc1.json next dev --port 3100
const fs = require('fs');
const out = process.argv[2];
if (!out) { console.error('usage: make-sc1-fixture.js <out.json>'); process.exit(2); }
const CITIES = [
  ['Germany', 'Dortmund', 51.5136, 7.4653], ['Portugal', 'Lisbon', 38.7223, -9.1393], ['Italy', 'Milan', 45.4642, 9.19],
  ['Spain', 'San Sebastian', 43.3183, -1.9812], ['England', 'Wolverhampton', 52.5862, -2.1288], ['France', 'Saint-Etienne', 45.4397, 4.3872],
  ['Netherlands', 'Alkmaar', 52.6324, 4.7534], ['Brazil', 'Sao Paulo', -23.5505, -46.6333], ['Argentina', 'Buenos Aires', -34.6037, -58.3816],
  ['United States', 'Columbus', 39.9612, -82.9988], ['Japan', 'Kawasaki', 35.5308, 139.7029], ['Belgium', 'Bruges', 51.2093, 3.2247],
];
const LEAGUES = [
  'Synthetic Bundesliga', 'Synthetic Primeira Liga Portugal Betclic', 'Synthetic Serie A', 'Synthetic La Liga', 'Synthetic Premier League',
  'Synthetic Ligue 1', 'Synthetic Eredivisie', 'Synthetic Campeonato Brasileiro Serie A', 'Synthetic Liga Profesional de Futbol', 'Synthetic Major League Soccer',
];
const LONG = ['Maximiliano', 'Bartholomew', 'Aleksandrovich', 'Oluwaseun', 'Jean-Baptiste', 'Konstantinos', 'Thorgrimsson'];
let n = 0;
const player = (li, pi) => {
  n += 1;
  const c = CITIES[(li + (pi % 3 === 2 ? 2 : 0) + (pi === 4 ? 10 : 0)) % CITIES.length];
  const long = pi % 2 === 0;
  const name = long ? `Synthetic ${LONG[n % LONG.length]} Fernandez-Okonkwo van der Testplayer ${n}` : `Synthetic Player ${n}`;
  const club = long ? `Synthetic Sporting Athletic Football Club of ${c[1]} 1899` : `Synthetic ${c[1]} FC`;
  const games = Array.from({ length: n === 1 ? 12 : pi === 3 ? 0 : 3 }, (_, g) => ({
    date: n === 2 && g === 1 ? '13/12/2026' : `2026-${String(12 - Math.floor(g / 4)).padStart(2, '0')}-${String(27 - (g % 4) * 7).padStart(2, '0')}`,
    opponent: g % 2 ? `Synthetic Opponent ${g}` : `Synthetic Borussia Real Atletico Opponent United ${g}`,
    score: `${g % 4}-${(g + 1) % 3}`, rating: g === 2 ? null : 6 + ((n + g) % 30) / 10, minutes: g === 2 ? null : 90 - g * 5, goals: g % 3, assists: g % 2,
    highlight_url: g % 3 === 0 ? `https://example.com/synthetic-highlight-${n}-${g}` : null,
  }));
  return {
    rank: pi + 1, player: name, age: 17 + (n % 5), club, city: n === 9 ? 'Nowhere Known' : c[1], lat: n === 9 ? null : c[2], lng: n === 9 ? null : c[3],
    cards: [
      { set: long ? 'Synthetic Chrome Competition Collection Sapphire Edition Rookie Debut Patch Autographs' : 'Synthetic Chrome', season: '2025-26', card_number: long ? 'RDPA-SYN-' + n : String(n) },
      ...(pi % 2 ? [] : [{ set: 'Synthetic Base', season: '2025-26', card_number: String(100 + n) }]),
    ],
    stats: { apps: 10 + (n % 9), starts: 5 + (n % 9), goals: n % 7, assists: n % 4, rating: pi === 3 ? null : Math.round((6.2 + ((n * 7) % 19) / 10) * 100) / 100 },
    games,
    ebay: [
      { label: 'Numbered parallels', url: `https://www.ebay.com/sch/i.html?_nkw=synthetic+player+${n}+numbered` },
      { label: 'Autographs', url: `https://www.ebay.com/sch/i.html?_nkw=synthetic+player+${n}+auto` },
      ...(long ? [{ label: 'Synthetic Chrome Sapphire Edition rookie debut patch autographs, graded', url: `https://www.ebay.co.uk/sch/i.html?_nkw=synthetic+${n}` }] : []),
    ],
    source_url: `https://example.com/synthetic-player-${n}`,
  };
};
const data = {
  updated: new Date().toISOString().slice(0, 10),
  leagues: LEAGUES.map((league, li) => ({ league, country: CITIES[li][0], players: Array.from({ length: li === 0 ? 7 : li === 9 ? 2 : 5 }, (_, pi) => player(li, pi)) })),
};
fs.writeFileSync(out, JSON.stringify(data, null, 1));
console.log(`wrote ${out}: ${data.leagues.length} leagues, ${n} players`);
