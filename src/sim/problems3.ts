/**
 * Practice problems that go with the newer lessons: queues for slow work,
 * fan-out, read replicas, consistency, cost, and a Black Friday rush.
 * Targets are calibrated by src/sim/__tests__/challenges.test.ts.
 */
import type { ChallengeSpec } from './spec'
import { AS, C, E, N, U } from './problems'

export const NEW_PROBLEMS: ChallengeSpec[] = [
  // ------------------------------------------------------------ Easy
  {
    v: 1, id: 'cache-aside', title: 'Product Pages with Cache-Aside', difficulty: 'Easy', topic: 'Caching', tags: ['cache-aside', 'read-heavy', 'starter'],
    brief: 'An online shop shows product pages to 600k shoppers a day. 97% of requests are reads of the same few thousand products, and the database is falling over at the evening peak.',
    concepts: ['cache-aside reads', 'writes go to the database', 'hit rate decides the load'],
    hints: ['How many different products are people actually reading?', 'On a miss, who fills the cache?'],
    targets: { p99: 240, availability: 0.999, budget: 14000 },
    checks: [C.cache('Product pages'), C.lb, C.sqlAz],
    steps: [
      { title: 'Every read hits Postgres', why: 'The same popular products are fetched from the database thousands of times a second, and it runs out of capacity at the peak.' },
      { title: 'Cache-aside in front of Postgres', why: 'The API checks the cache first; on a miss it reads Postgres and stores the result. Writes go straight to the database. With 90% of reads answered from memory, Postgres has room again.' },
    ],
    nodes: [
      U('u', 1, 'Shoppers', 'city-nyc', 600000, 1, 0.97, 8),
      N('lb', 'lb', 1, 1, 'Load Balancer'),
      N('api', 'app', 2, 1, 'Product API', AS(6, 40)),
      N('c', 'cache', 3, 0.2, 'Product cache', { hitRate: 0.9 }, 1),
      N('db', 'sql', 4, 1, 'Products DB', { size: 'L', multiAz: true }),
    ],
    edges: [E('u', 'lb'), E('lb', 'api'), E('api', 'db', { until: 1 }), E('api', 'c', { from: 1, filter: 'read' }), E('c', 'db', { from: 1 }), E('api', 'db', { from: 1, filter: 'write' })],
  },
  {
    v: 1, id: 'receipts', title: 'Order Receipts from a Slow Provider', difficulty: 'Easy', topic: 'Async processing', tags: ['queue', 'workers', 'email', 'slow dependency'],
    brief: 'Every order sends a receipt email. The email provider is slow (about 900 ms) and occasionally down, and checkout currently waits for it. Checkout must stay fast and never fail because of email.',
    concepts: ['respond first, send later', 'workers drain a queue', 'a slow dependency sets your p99'],
    hints: ['Does the customer need the email before the order page loads?', 'Workers only have to keep up on average.'],
    targets: { p99: 250, availability: 0.999, budget: 19500, backlogSec: 60 },
    checks: [C.queue(['app'], ['notify'], 'Receipts go out from a queue', 'Checkout answers at once; a slow or broken email provider only delays the email.'), C.lb, C.sqlAz],
    steps: [
      { title: 'Send the email inside checkout', why: 'Every order waits about a second for the email provider, and an outage there fails orders.' },
      { title: 'Queue the receipts', why: 'Checkout writes the order and puts a message on a queue. Workers send the emails at their own pace and retry later if the provider is down.' },
    ],
    nodes: [
      U('u', 1, 'Shoppers', 'city-nyc', 300000, 1, 0.97, 4),
      N('lb', 'lb', 1, 1, 'Load Balancer'),
      N('api', 'app', 2, 1, 'Checkout API', AS(4, 30)),
      N('db', 'sql', 3, 0.2, 'Orders DB', { multiAz: true }),
      N('q', 'queue', 3, 1.8, 'Receipts', {}, 1),
      N('w', 'worker', 4, 1.8, 'Email workers', AS(2, 20), 1),
      N('mail', 'notify', 5, 1.8, 'Email provider', { latencyMs: 900, unitCost: 0.1 }),
    ],
    edges: [E('u', 'lb'), E('lb', 'api'), E('api', 'db'), E('api', 'mail', { filter: 'write', until: 1 }), E('api', 'q', { from: 1, filter: 'write' }), E('q', 'w', { from: 1 }), E('w', 'mail', { from: 1 })],
  },
  {
    v: 1, id: 'account-pages', title: 'Account Pages on Read Replicas', difficulty: 'Easy', topic: 'Scaling basics', tags: ['read replicas', 'read-heavy', 'Postgres'],
    brief: 'A bank shows customers their account pages: 700k people at the evening peak, 95% reads. Every page is personal and changes often, so a cache would mostly miss. One Postgres server cannot keep up.',
    concepts: ['replicas share the reads', 'writes stay on the primary', 'replicas double as failover'],
    hints: ['Would a cache help if every page is different and changes often?', 'What happens to writes when you add a copy?'],
    targets: { p99: 240, availability: 0.999, budget: 13500 },
    checks: [{ type: 'config', kinds: ['sql'], field: 'replicas', op: '>=', value: 1, label: 'Reads are spread over replicas', why: 'Each replica is a full copy that can answer reads, so the primary only has to take the writes.' }, C.sqlAz, C.lb],
    steps: [
      { title: 'One Postgres for everything', why: 'Reads pile onto a single server and it runs out of capacity at the evening peak.' },
      { title: 'Two read replicas and a standby', why: 'Replicas take the reads. A Multi-AZ standby keeps the primary alive through a zone outage. Pages that must show a just-saved change read from the primary.' },
    ],
    nodes: [
      U('u', 1, 'Account holders', 'city-nyc', 700000, 1, 0.95, 6),
      N('lb', 'lb', 1, 1, 'Load Balancer'),
      N('api', 'app', 2, 1, 'Accounts API', AS(6, 40)),
      N('db', 'sql', 3, 1, 'Accounts DB', { size: 'L' }, 0, { at: { '1': { replicas: 2, multiAz: true } } }),
    ],
    edges: [E('u', 'lb'), E('lb', 'api'), E('api', 'db')],
  },
  // ------------------------------------------------------------ Medium
  {
    v: 1, id: 'order-events', title: 'Order Events to Many Teams', difficulty: 'Medium', topic: 'Async & fan-out', tags: ['pub/sub', 'fan-out', 'decoupling'],
    brief: 'When an order is placed, three teams care: email sends a confirmation, search updates stock counts, and analytics records the sale. Today checkout calls all three and waits. Any of them being slow or down hurts checkout.',
    concepts: ['publish one event, many subscribers', 'producers do not wait for consumers', 'add consumers without touching checkout'],
    hints: ['Does checkout need an answer from analytics?', 'What should happen when a fourth team wants order events next month?'],
    targets: { p99: 240, availability: 0.999, budget: 26000 },
    checks: [
      C.has(['pubsub', 'stream'], 'Orders are published as events', 'One message per order, delivered to every team that subscribes.'),
      C.queue(['app'], ['notify', 'search', 'warehouse'], 'Checkout never calls the other teams directly', 'Each team reads the events at its own pace; their outages stay their own.'),
      C.sqlAz,
    ],
    steps: [
      { title: 'Checkout calls every team', why: 'Each order waits for email, search and analytics in turn, and fails if any of them does.' },
      { title: 'Publish an order event', why: 'Checkout writes the order, publishes one event and returns. Each team subscribes to the topic and handles events on its own schedule.' },
    ],
    nodes: [
      U('u', 1, 'Shoppers', 'city-nyc', 240000, 1, 0.95, 4),
      N('lb', 'lb', 1, 1, 'Load Balancer'),
      N('api', 'app', 2, 1, 'Checkout API', AS(4, 30)),
      N('db', 'sql', 3, 0, 'Orders DB', { multiAz: true }),
      N('t', 'pubsub', 3, 2, 'Order events', {}, 1),
      N('mail', 'notify', 4, 1.2, 'Confirmation email', { unitCost: 0.1 }),
      N('srch', 'search', 4, 2.4, 'Product search', AS(3, 12)),
      N('wh', 'warehouse', 4, 3.6, 'Sales analytics'),
    ],
    edges: [
      E('u', 'lb'), E('lb', 'api'), E('api', 'db'),
      E('api', 'mail', { mode: 'all', filter: 'write', until: 1 }), E('api', 'srch', { mode: 'all', filter: 'write', until: 1 }), E('api', 'wh', { mode: 'all', filter: 'write', until: 1 }),
      E('api', 't', { from: 1, filter: 'write' }), E('t', 'mail', { from: 1, mode: 'all' }), E('t', 'srch', { from: 1, mode: 'all' }), E('t', 'wh', { from: 1, mode: 'all' }),
    ],
  },
  {
    v: 1, id: 'black-friday', title: 'Black Friday Checkout', difficulty: 'Medium', topic: 'Spikes', tags: ['spike', 'autoscaling', 'queue', 'cache'],
    brief: 'At noon on Black Friday traffic jumps sixfold for half an hour. Shoppers browse the catalogue and place orders. Orders may be confirmed up to 15 minutes late, but none may be lost, and browsing must stay fast.',
    concepts: ['autoscale with a high enough maximum', 'cache the catalogue', 'queue orders so the database writes at a steady pace'],
    hints: ['What is the most servers you could need at 12:00, and is your maximum above it?', 'Autoscaling reacts after the load arrives. The sale time is known in advance.', 'Which requests must finish now, and which can finish in a few minutes?'],
    targets: { p99: 250, availability: 0.999, budget: 32000, backlogSec: 900 },
    checks: [C.autoscale, C.cache('Catalogue pages'), C.queue(['app'], ['sql'], 'Orders are queued before the database', 'Workers write orders as fast as the database allows; the queue holds the rest of the rush.'), C.sqlAz],
    steps: [
      { title: 'A fleet sized for a normal day', why: 'Fifteen servers cope until noon. Then six times the traffic arrives and most requests are dropped.' },
      { title: 'Pre-scale, autoscale and cache', why: 'The sale starts at a known time, so the minimum is raised to 80 servers before noon; autoscaling covers the rest up to 100. Starting servers takes minutes, so waiting for the rush to scale would drop the first wave. A cache answers most catalogue reads.' },
      { title: 'Queue the orders', why: 'Orders go onto a queue and workers write them at a pace the database can sustain. During the rush the backlog grows for a few minutes, then drains.' },
    ],
    nodes: [
      U('u', 1, 'Shoppers', 'city-nyc', 300000, 2, 0.9, 10, 'spike'),
      N('lb', 'lb', 1, 1, 'Load Balancer'),
      N('api', 'app', 2, 1, 'Shop API', { instances: 15 }, 0, { at: { '1': AS(80, 100) } }),
      N('c', 'cache', 3, 0, 'Catalogue cache', { hitRate: 0.9, instances: 3 }, 1),
      N('q', 'queue', 3, 2, 'Orders', {}, 2),
      N('w', 'worker', 4, 2, 'Order workers', AS(3, 15), 2),
      N('db', 'sql', 5, 1, 'Shop DB', { size: 'XL', multiAz: true }),
    ],
    edges: [
      E('u', 'lb'), E('lb', 'api'), E('api', 'db', { until: 1 }),
      E('api', 'c', { from: 1, filter: 'read' }), E('c', 'db', { from: 1 }), E('api', 'db', { from: 1, until: 2, filter: 'write' }),
      E('api', 'q', { from: 2, filter: 'write' }), E('q', 'w', { from: 2 }), E('w', 'db', { from: 2 }),
    ],
  },
  {
    v: 1, id: 'steady-budget', title: 'Partner API on a Budget', difficulty: 'Medium', topic: 'Cost', tags: ['reserved', 'ARM', 'cost'],
    brief: 'Partner systems call your API around the clock at a steady 10,000 requests a second. The design works; finance says it costs too much. Keep it as fast and reliable, and bring it under budget.',
    concepts: ['reserve always-on capacity', 'ARM instances', 'right-size before you buy'],
    hints: ['The load is the same at 4 am as at 4 pm. What does that mean for how you pay?', 'Which parts run all day?'],
    targets: { p99: 200, availability: 0.999, budget: 4300 },
    checks: [C.lb, C.sqlAz],
    steps: [
      { title: 'Everything on demand', why: 'It works and it is fast, but every server is billed at list price, as if the load might vanish tomorrow.' },
      { title: 'Reserve the baseline, move to ARM', why: 'Load never drops, so a one-year reservation for the API and the database is about 40% cheaper. ARM instances save roughly another 20% for the same work.' },
    ],
    nodes: [
      U('u', 1, 'Partner systems', 'us-east-1', 20000, 30, 0.9, 1, 'steady'),
      N('lb', 'lb', 1, 1, 'Load Balancer'),
      N('api', 'app', 2, 1, 'Partner API', { instances: 9, size: 'L' }, 0, { at: { '1': { pricing: 'reserved', arch: 'arm' } } }),
      N('db', 'sql', 3, 1, 'Postgres', { size: 'XL', multiAz: true, replicas: 1 }, 0, { at: { '1': { pricing: 'reserved', arch: 'arm' } } }),
    ],
    edges: [E('u', 'lb'), E('lb', 'api'), E('api', 'db')],
  },
  // ------------------------------------------------------------ Hard
  {
    v: 1, id: 'likes-global', title: 'Global Likes, Fast Writes', difficulty: 'Hard', topic: 'Multi-region', tags: ['consistency', 'global database', 'GeoDNS'],
    brief: 'A social app has users in North America, Europe and Asia who like and follow each other constantly. Every tap must feel instant wherever you are. A like may take a moment to appear on the other side of the world.',
    concepts: ['serve users from the nearest region', 'eventual consistency for counters and likes', 'global database replication'],
    hints: ['Where are the servers that a user in Singapore talks to?', 'Does a like need every region to agree before you answer?'],
    targets: { p99: 280, availability: 0.999, budget: 62000 },
    checks: [C.regions(3), C.has(['dns'], 'Users reach the nearest region', 'GeoDNS sends each user to the closest healthy region.'), { type: 'config', kinds: ['globaldb'], field: 'consistency', op: '==', value: 'eventual', label: 'Likes are eventually consistent', why: 'Waiting for every region to agree adds cross-ocean round trips to every like.' }],
    steps: [
      { title: 'One region serves the world', why: 'Users in Europe and Asia cross an ocean for every tap.' },
      { title: 'APIs in three regions', why: 'GeoDNS sends each user to the nearest region, but every write still waits for the other regions to agree.' },
      { title: 'Eventual consistency for likes', why: 'Each region accepts writes locally and replicates them in the background. A like shows up elsewhere within a second; nobody waits for it.' },
    ],
    nodes: [
      U('us', 0, 'Users · Americas', 'city-nyc', 1000000, 3, 0.7, 2),
      U('eu', 1.1, 'Users · Europe', 'city-london', 600000, 3, 0.7, 2),
      U('as', 2.2, 'Users · Asia', 'ap-southeast-1', 600000, 3, 0.7, 2),
      N('dns', 'dns', 1, 1.1, 'GeoDNS'),
      N('a1', 'app', 2, -0.2, 'API · US', { region: 'us-east-1', ...AS(10, 80) }),
      N('a2', 'app', 2, 1.1, 'API · EU', { region: 'eu-west-1', ...AS(6, 60) }, 1),
      N('a3', 'app', 2, 2.4, 'API · Asia', { region: 'ap-southeast-1', ...AS(6, 60) }, 1),
      N('db', 'globaldb', 3, 1.1, 'Likes and follows', { consistency: 'strong', shards: 16 }, 0, { at: { '2': { consistency: 'eventual' } } }),
    ],
    edges: [
      E('us', 'dns'), E('eu', 'dns'), E('as', 'dns'),
      E('dns', 'a1'), E('dns', 'a2', { from: 1 }), E('dns', 'a3', { from: 1 }),
      E('a1', 'db'), E('a2', 'db', { from: 1 }), E('a3', 'db', { from: 1 }),
    ],
  },
]
