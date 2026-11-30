/**
 * Practice problems for scaling out, search, streams, spikes and public APIs.
 * Targets are calibrated by src/sim/__tests__/challenges.test.ts.
 */
import type { ChallengeSpec } from './spec'
import { AS, C, E, N, U } from './problems'

export const MORE_PRACTICE: ChallengeSpec[] = [
  // ------------------------------------------------------------ Easy
  {
    v: 1, id: 'big-box', title: 'Outgrowing One Big Server', difficulty: 'Easy', topic: 'Scaling basics', tags: ['scale out', 'load balancer', 'autoscaling'],
    brief: 'A booking site runs on the largest server money can buy, and the evening peak is now more than it can take. There is no bigger size to move to.',
    concepts: ['scale out, not up', 'stateless servers behind a load balancer', 'no single point of failure'],
    hints: ['What is the largest instance size, and is the API already on it?', 'What happens to a single server when its zone goes down?'],
    targets: { p99: 250, availability: 0.999, budget: 7600 },
    checks: [C.lb, C.autoscale, { type: 'resilient', kinds: ['app'], label: 'The API survives losing a zone', why: 'Two or more servers spread over zones mean one zone can fail without an outage.' }],
    steps: [
      { title: 'One XL server', why: 'It is the biggest size there is, and at the evening peak it still drops requests.' },
      { title: 'A fleet of smaller servers', why: 'A load balancer spreads requests over an autoscaling group of L servers: more total capacity, room to grow, and no single machine to lose.' },
    ],
    nodes: [
      U('u', 1, 'Travellers', 'city-london', 150000, 2, 0.9, 8),
      N('lb', 'lb', 1, 1, 'Load Balancer', { region: 'eu-west-1' }, 1),
      N('api', 'app', 2, 1, 'Booking API', { region: 'eu-west-1', instances: 1, size: 'XL' }, 0, { at: { '1': { size: 'L', ...AS(2, 12) } } }),
      N('db', 'sql', 3, 1, 'Bookings DB', { region: 'eu-west-1', size: 'L', multiAz: true }),
    ],
    edges: [E('u', 'api', { until: 1 }), E('u', 'lb', { from: 1 }), E('lb', 'api', { from: 1 }), E('api', 'db')],
  },
  {
    v: 1, id: 'school-photos', title: 'Photo Sharing for a School', difficulty: 'Easy', topic: 'Media & CDN', tags: ['CDN', 'object storage', 'cost'],
    brief: 'Parents view class photos from trips and events. Photos are large, never change after upload, and are viewed hundreds of times each. The cloud bill is mostly data transfer.',
    concepts: ['serve unchanging files from a CDN', 'object storage for files', 'data transfer is billed per GB'],
    hints: ['Where is the bill coming from?', 'Does a photo ever change after it is uploaded?'],
    targets: { p99: 140, availability: 0.999, budget: 33000 },
    checks: [C.cdn('Photos'), C.lb],
    steps: [
      { title: 'Every photo through the servers', why: 'Each view pulls 400 KB through the API and out of the region, billed per gigabyte.' },
      { title: 'CDN in front', why: 'Edge locations near parents keep copies of each photo; the region sends each one once instead of once per view.' },
    ],
    nodes: [
      U('u', 1, 'Parents', 'city-london', 60000, 1, 0.97, 400),
      N('cdn', 'cdn', 1, 1, 'CDN', { hitRate: 0.9 }, 1),
      N('lb', 'lb', 2, 1, 'Load Balancer', { region: 'eu-west-1' }),
      N('api', 'app', 3, 1, 'Gallery API', { region: 'eu-west-1', ...AS(2, 12) }),
      N('s3', 'storage', 4, 1, 'Photos', { region: 'eu-west-1' }),
    ],
    edges: [E('u', 'lb', { until: 1 }), E('u', 'cdn', { from: 1 }), E('cdn', 'lb', { from: 1 }), E('lb', 'api'), E('api', 's3')],
  },
  {
    v: 1, id: 'job-search', title: 'Job Board Search', difficulty: 'Easy', topic: 'Search', tags: ['search index', 'read-heavy'],
    brief: 'Job seekers search listings by title, skills and city. Every search is a "contains these words" query against Postgres, and the database is falling behind at lunchtime.',
    concepts: ['search belongs in a search index', 'the database keeps the truth', 'reads and writes take different paths'],
    hints: ['Can the database use a normal index for "contains these words"?', 'Which requests still need Postgres?'],
    targets: { p99: 360, availability: 0.999, budget: 9500 },
    checks: [C.has(['search'], 'Searches use a search index', 'An inverted index finds matching listings without scanning every row.'), C.lb, C.sqlAz],
    steps: [
      { title: 'Search with SQL', why: 'Each search scans rows; at lunchtime the database is overloaded and new listings fail to save.' },
      { title: 'Search cluster for reads', why: 'Searches go to a search cluster; new and edited listings go to Postgres, which feeds the index.' },
    ],
    nodes: [
      U('u', 1, 'Job seekers', 'city-nyc', 300000, 1, 0.95, 8),
      N('lb', 'lb', 1, 1, 'Load Balancer'),
      N('api', 'app', 2, 1, 'Jobs API', AS(4, 30)),
      N('srch', 'search', 3, 0.3, 'Listing search', AS(4, 16), 1),
      N('db', 'sql', 3, 1.7, 'Listings DB', { size: 'M', multiAz: true }),
    ],
    edges: [E('u', 'lb'), E('lb', 'api'), E('api', 'db', { until: 1 }), E('api', 'srch', { from: 1, filter: 'read' }), E('api', 'db', { from: 1, filter: 'write' })],
  },
  // ------------------------------------------------------------ Medium
  {
    v: 1, id: 'news-spike', title: 'Breaking News Spike', difficulty: 'Medium', topic: 'Spikes', tags: ['CDN', 'spike', 'autoscaling', 'cache'],
    brief: 'A news site sees six times its normal traffic for half an hour when a big story breaks at noon. Almost everyone reads the same few articles.',
    concepts: ['cache the same pages at the edge', 'autoscale what is left', 'protect the database'],
    hints: ['How many different pages are people reading during the spike?', 'What reaches your servers if the edge answers most requests?'],
    targets: { p99: 170, availability: 0.999, budget: 112000 },
    checks: [C.cdn('Articles'), C.autoscale, C.sqlAz],
    steps: [
      { title: 'Ten servers for a normal day', why: 'At noon six times the traffic arrives and most of it is dropped.' },
      { title: 'CDN for articles, autoscaling behind it', why: 'The edge answers almost every article request. The few that get through hit an autoscaling API and a cache.' },
    ],
    nodes: [
      U('u', 1, 'Readers', 'city-nyc', 400000, 2, 0.99, 60, 'spike'),
      N('cdn', 'cdn', 1, 1, 'CDN', { hitRate: 0.95 }, 1),
      N('lb', 'lb', 2, 1, 'Load Balancer'),
      N('api', 'app', 3, 1, 'Article API', { instances: 10 }, 0, { at: { '1': AS(6, 40) } }),
      N('c', 'cache', 4, 0.3, 'Article cache', { hitRate: 0.9 }, 1),
      N('db', 'sql', 4, 1.7, 'Articles DB', { multiAz: true }),
    ],
    edges: [
      E('u', 'lb', { until: 1 }), E('u', 'cdn', { from: 1 }), E('cdn', 'lb', { from: 1 }), E('lb', 'api'),
      E('api', 'db', { until: 1 }), E('api', 'c', { from: 1, filter: 'read' }), E('c', 'db', { from: 1 }), E('api', 'db', { from: 1, filter: 'write' }),
    ],
  },
  {
    v: 1, id: 'smart-meters', title: 'Smart Meter Readings', difficulty: 'Medium', topic: 'Data pipelines', tags: ['stream', 'aggregation', 'IoT'],
    brief: 'Two million electricity meters each send a reading every minute, around the clock. The utility needs per-household totals every few seconds for bills and outage alerts.',
    concepts: ['streams absorb steady firehoses', 'aggregate before you store', 'size shards for the peak'],
    hints: ['How many writes a second is that, and can one database take it?', 'Does the database need every reading, or totals?'],
    targets: { p99: 190, availability: 0.999, budget: 20500 },
    checks: [C.has(['stream'], 'Readings go into an event stream', 'A stream takes tens of thousands of events a second and keeps them in order per meter.'), C.has(['streamproc'], 'A stream processor aggregates readings', 'One total per household per interval instead of every reading.'), C.queue(['app'], ['sql'], 'The ingest API never writes readings to the database directly', 'The database only sees aggregated totals.')],
    steps: [
      { title: 'Insert every reading', why: 'About 33,000 inserts a second, all day: no single database keeps up.' },
      { title: 'Stream, aggregate, store totals', why: 'Readings go onto a sharded stream; a stream processor keeps running totals per household and writes them every few seconds.' },
    ],
    nodes: [
      U('m', 1, 'Smart meters', 'eu-west-1', 2000000, 1, 0, 1, 'steady'),
      N('lb', 'lb', 1, 1, 'Load Balancer', { region: 'eu-west-1' }),
      N('api', 'app', 2, 1, 'Ingest API', { region: 'eu-west-1', ...AS(30, 80) }),
      N('st', 'stream', 3, 1, 'Readings stream', { region: 'eu-west-1', shards: 45 }, 1),
      N('sp', 'streamproc', 4, 1, 'Household totals', { region: 'eu-west-1', ...AS(6, 20) }, 1),
      N('db', 'sql', 5, 1, 'Billing DB', { region: 'eu-west-1', size: 'XL', multiAz: true }),
    ],
    edges: [E('m', 'lb'), E('lb', 'api'), E('api', 'db', { until: 1 }), E('api', 'st', { from: 1 }), E('st', 'sp', { from: 1 }), E('sp', 'db', { from: 1 })],
  },
  {
    v: 1, id: 'reports', title: 'Reports Without Slowing Users', difficulty: 'Medium', topic: 'Data pipelines', tags: ['warehouse', 'analytics', 'OLTP vs OLAP'],
    brief: 'A SaaS app\'s customers keep dashboards open that refresh every ten seconds, each scanning months of their data in the same Postgres that serves the app. The app now fails during office hours. Dashboards may take a second or two to load.',
    concepts: ['separate analytics from the live database', 'stream changes into a warehouse', 'columnar storage for big scans'],
    hints: ['Do reports need data from this very second?', 'What kind of database is built for scanning lots of rows?'],
    targets: { p99: 2300, availability: 0.999, budget: 28000 },
    checks: [C.has(['warehouse'], 'Reports run on a data warehouse', 'Columnar storage scans months of data without touching the live database.'), { type: 'path', from: ['client'], to: ['warehouse'], label: 'Report requests reach the warehouse', why: 'The report path never touches the app database.' }, C.sqlAz],
    steps: [
      { title: 'Reports on the app database', why: 'Every report is a heavy scan on the primary, and app requests queue behind it.' },
      { title: 'Warehouse for reports', why: 'Changes stream from the app into a warehouse every few seconds. Dashboards query the warehouse through a cache of recent results, and the app database serves only the app.' },
    ],
    nodes: [
      U('u', 0.4, 'App users', 'city-nyc', 200000, 2, 0.85, 6),
      U('r', 1.6, 'Dashboards', 'city-nyc', 30000, 6, 1, 50),
      N('lb', 'lb', 1, 1, 'Load Balancer'),
      N('api', 'app', 2, 0.4, 'App API', AS(4, 30)),
      N('rep', 'app', 2, 1.6, 'Reports API', AS(2, 10), 1),
      N('db', 'sql', 3, 0.4, 'App DB', { size: 'L', multiAz: true }),
      N('rc', 'cache', 3, 1.6, 'Report results', { hitRate: 0.9 }, 1),
      N('st', 'stream', 4, 0.4, 'Change stream', {}, 1),
      N('wh', 'warehouse', 4, 1.6, 'Warehouse', { instances: 4 }, 1),
    ],
    edges: [
      E('u', 'lb'), E('r', 'lb', { until: 1 }), E('lb', 'api'), E('api', 'db'),
      E('r', 'rep', { from: 1 }), E('rep', 'rc', { from: 1 }), E('rc', 'wh', { from: 1 }), E('api', 'st', { from: 1, filter: 'write' }), E('st', 'wh', { from: 1 }),
    ],
  },
  {
    v: 1, id: 'public-api', title: 'Public API with Keys', difficulty: 'Medium', topic: 'Security', tags: ['API gateway', 'rate limiting', 'auth'],
    brief: 'You are opening your product to outside developers. Every call must carry a valid key, each key gets a fair budget, and one misbehaving integration must not take the API down for everyone.',
    concepts: ['a gateway as the front door', 'check keys once, cheaply', 'rate limit per key'],
    hints: ['Where should a bad key be rejected: before or after your servers do any work?', 'What stops one partner from using all the capacity?'],
    targets: { p99: 260, availability: 0.999, budget: 21000 },
    checks: [C.has(['gateway'], 'Calls come in through an API gateway', 'One front door for routing, keys, quotas and logging.'), C.has(['ratelimiter', 'waf'], 'Each key is rate limited', 'Budgets per key keep one integration from starving the rest.'), C.has(['auth'], 'Keys are checked by an auth service', 'Key checks are cached, so they cost a millisecond, not a database query.')],
    steps: [
      { title: 'Servers open to the internet', why: 'Every call reaches the servers before anyone checks who sent it, and nothing limits how much a partner can send.' },
      { title: 'Gateway, keys and budgets', why: 'An API gateway is the front door: it checks each key with the auth service, applies per-key rate limits, and only then routes to the servers.' },
    ],
    nodes: [
      U('d', 1, 'Partner apps', 'us-east-1', 20000, 15, 0.8, 4),
      N('gw', 'gateway', 1, 1, 'API Gateway', {}, 1),
      N('rl', 'ratelimiter', 2, 1, 'Per-key limits', { rateLimit: 20000 }, 1),
      N('lb', 'lb', 1, 1, 'Load Balancer', {}, 0, { until: 1 }),
      N('api', 'app', 3, 1, 'Public API', AS(4, 30)),
      N('auth', 'auth', 4, 0.3, 'Key check', {}, 1),
      N('db', 'nosql', 4, 1.7, 'Data'),
    ],
    edges: [
      E('d', 'lb', { until: 1 }), E('lb', 'api', { until: 1 }),
      E('d', 'gw', { from: 1 }), E('gw', 'rl', { from: 1 }), E('rl', 'api', { from: 1 }), E('api', 'auth', { from: 1, mode: 'all' }), E('api', 'db'),
    ],
  },
  // ------------------------------------------------------------ Hard
  {
    v: 1, id: 'ticket-drop', title: 'Concert Ticket Drop', difficulty: 'Hard', topic: 'Spikes', tags: ['spike', 'queue', 'pre-scaling', 'CDN'],
    brief: 'Tickets for a stadium tour go on sale at noon. Fans refresh the event page and hammer "buy" for half an hour at six times the normal traffic. No ticket may be sold twice and the site must not fall over; fans can wait in line up to 15 minutes for their confirmation.',
    concepts: ['pre-scale for a known start time', 'serve the event page from the edge', 'queue purchases into a strongly consistent store'],
    hints: ['The sale time is known. Should you wait for autoscaling to notice?', 'Which requests are the same for every fan?', 'Do purchases have to finish in the same request?'],
    targets: { p99: 180, availability: 0.999, budget: 72000, backlogSec: 900 },
    checks: [C.cdn('Event pages'), C.autoscale, C.queue(['app'], ['sql'], 'Purchases are queued before the database', 'Workers sell tickets in order at a pace the database can take, so nothing is double-sold.'), C.sqlAz],
    steps: [
      { title: 'A normal-day fleet', why: 'At noon the API and database are swamped, and purchases fail at random.' },
      { title: 'Edge for the event page, pre-scaled API', why: 'The CDN answers the event page for everyone. The API is scaled up before noon instead of waiting for the rush.' },
      { title: 'Queue the purchases', why: 'Each purchase is queued and processed in order by workers against a Multi-AZ database, so every seat is sold once. The seat map comes from a cache, so browsing does not compete with selling.' },
    ],
    nodes: [
      U('u', 1, 'Fans', 'city-nyc', 250000, 3, 0.9, 20, 'spike'),
      N('cdn', 'cdn', 1, 1, 'CDN', { hitRate: 0.85 }, 1),
      N('lb', 'lb', 2, 1, 'Load Balancer'),
      N('api', 'app', 3, 1, 'Tickets API', { instances: 12 }, 0, { at: { '1': AS(40, 80) } }),
      N('q', 'queue', 4, 1.7, 'Purchases', {}, 2),
      N('w', 'worker', 5, 1.7, 'Seat sellers', AS(4, 18), 2),
      N('c', 'cache', 4, 0.3, 'Seat map cache', { hitRate: 0.9 }, 2),
      N('db', 'sql', 6, 1, 'Seats DB', { size: 'XL', multiAz: true }),
    ],
    edges: [
      E('u', 'lb', { until: 1 }), E('u', 'cdn', { from: 1 }), E('cdn', 'lb', { from: 1 }), E('lb', 'api'),
      E('api', 'db', { until: 2 }), E('api', 'c', { from: 2, filter: 'read' }), E('c', 'db', { from: 2 }), E('api', 'q', { from: 2, filter: 'write' }), E('q', 'w', { from: 2 }), E('w', 'db', { from: 2 }),
    ],
  },
]
