/**
 * The Learn track: short lessons, each a few steps on a live board.
 * A step can load a board and set a task; the task's check runs against the
 * live simulation, so the lesson moves on when the learner has actually fixed it.
 */
import { buildFromSpec, type SpecEdge, type SpecNode } from './sim/spec'
import type { Graph } from './sim/scenarios'
import type { Chaos, GraphEdge, GraphNode, NodeConfig, NodeKind, Pattern, SimResult } from './sim/types'

type Ctx = { nodes: GraphNode[]; edges: GraphEdge[]; result: SimResult; chaos: Chaos }

export interface LessonStep {
  title: string
  /** paragraphs */
  text: string[]
  /** the one sentence to take away from this step */
  idea?: string
  board?: () => Graph
  task?: { prompt: string; done: (c: Ctx) => boolean; success: string }
}

export interface Lesson {
  id: string
  title: string
  summary: string
  minutes: number
  concept: string
  level?: 'Beginner' | 'Intermediate' | 'Advanced'
  /** what the learner can do afterwards */
  outcomes?: string[]
  steps: LessonStep[]
}

export interface Module {
  id: string
  title: string
  /** pastel family colour, as a CSS variable name */
  color: string
  lessons: string[]
}

const U = (key: string, row: number, label: string, region: string, users: number, rpm: number, read: number, kb: number, pattern: Pattern = 'steady'): SpecNode =>
  ({ key, kind: 'client', label, col: 0, row, config: { region, users, reqPerUserMin: rpm, readRatio: read, payloadKB: kb, pattern } })
const N = (key: string, kind: NodeKind, col: number, row: number, label: string, config: Partial<NodeConfig> = {}): SpecNode =>
  ({ key, kind, col, row, label, config, from: -1 })
const E = (a: string, b: string, o: Partial<SpecEdge> = {}): SpecEdge => ({ a, b, ...o })
const board = (nodes: SpecNode[], edges: SpecEdge[]) => () => buildFromSpec({ nodes, edges }, -1)

const ofKind = (c: Ctx, ...k: NodeKind[]) => c.nodes.filter((n) => k.includes(n.data.kind))
const util = (c: Ctx, n: GraphNode) => c.result.nodes[n.id]?.util ?? 0
const avail = (c: Ctx) => c.result.totals.availability
const p99 = (c: Ctx) => c.result.totals.p99
const fmtK = (n: number) => `$${(n / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k`
/** the bill lesson's target, calibrated in lessons.test.ts */
export const BILL_TARGET = 7_000

export const LESSONS: Lesson[] = [
  {
    id: 'latency', title: 'Distance is latency', concept: 'Network latency', minutes: 3,
    summary: 'Why a server on the other side of the world feels slow, however fast it is.',
    steps: [
      {
        title: 'Light is not instant',
        text: [
          'A request travels through fibre at about two thirds of the speed of light. That is roughly 1 ms of round trip for every 100 km.',
          'On this board, users in Sydney call a server in Virginia, about 16,000 km away. Look at their latency on the Users box: most of it is the trip, not the server.',
        ],
        board: board(
          [U('u', 1, 'Users · Sydney', 'ap-southeast-2', 20000, 6, 0.9, 10), N('lb', 'lb', 1, 1, 'Load Balancer', { region: 'us-east-1' }), N('app', 'app', 2, 1, 'API', { region: 'us-east-1', instances: 6 }), N('db', 'nosql', 3, 1, 'Data', { region: 'us-east-1' })],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db')],
        ),
      },
      {
        title: 'Move it closer',
        text: ['Click each component and change its Region to Sydney (ap-southeast-2). Change all three, so the API is not calling across the ocean either.'],
        task: { prompt: 'Get p99 latency under 100 ms.', done: (c) => p99(c) < 100 && c.result.totals.offered > 0, success: 'Same servers, a tenth of the latency. Where you run matters as much as what you run.' },
      },
      {
        title: 'What to remember',
        text: ['Put compute and data near your users. When users are everywhere, use several regions or a CDN at the edge. The Global read-heavy feed template shows both.'],
      },
    ],
  },
  {
    id: 'scaling', title: 'Scaling out', concept: 'Load balancing', minutes: 4,
    summary: 'One server has a ceiling. Many servers behind a load balancer do not.',
    steps: [
      {
        title: 'One box, too much traffic',
        text: [
          'Each app server handles about 800 requests a second at the default size (M). These users send about 3,300 a second.',
          'Watch the API box turn red and the success rate fall. Requests that do not fit are dropped.',
        ],
        board: board(
          [U('u', 1, 'Users', 'city-nyc', 200000, 1, 0.9, 10), N('app', 'app', 1, 1, 'API', { instances: 1 }), N('db', 'nosql', 2, 1, 'Data')],
          [E('u', 'app'), E('app', 'db')],
        ),
      },
      {
        title: 'Add servers behind a load balancer',
        text: ['Add a Load Balancer between the users and the API (Ctrl K, then type "load"). Then select the API and raise Instances, or turn on Autoscaling.'],
        task: {
          prompt: 'Reach 99.9% success with a load balancer in front.',
          done: (c) => avail(c) >= 0.999 && ofKind(c, 'lb', 'gateway').length > 0,
          success: 'The load balancer spreads requests and skips dead servers. Adding capacity is now a number, not a rewrite.',
        },
      },
      {
        title: 'What to remember',
        text: ['Keep servers stateless so any of them can take any request. Then scaling is just adding more, and autoscaling does it for you as the day goes up and down.'],
      },
    ],
  },
  {
    id: 'caching', title: 'Caching', concept: 'Caching', minutes: 4,
    summary: 'Answer the same question once, then serve it from memory.',
    steps: [
      {
        title: 'The database is the bottleneck',
        text: ['This product page is read 50 times for every write. Every read goes to Postgres, which is past its limit.'],
        board: board(
          [U('u', 1, 'Shoppers', 'city-nyc', 300000, 1, 0.98, 10), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'API', { instances: 20 }), N('db', 'sql', 4, 1, 'Postgres', { size: 'M' })],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db')],
        ),
      },
      {
        title: 'Put a cache in front',
        text: [
          'Add a Redis cache. Connect API → Redis and Redis → Postgres. Then click the API → Postgres connection and set it to carry Writes only, so reads go through the cache.',
        ],
        task: {
          prompt: 'Get Postgres under 60% busy.',
          done: (c) => ofKind(c, 'cache').length > 0 && ofKind(c, 'sql').every((n) => util(c, n) < 0.6),
          success: 'Most reads never reach the database now. That is also why the cache\'s hit rate is the number to watch.',
        },
      },
      {
        title: 'What to remember',
        text: ['Caches trade freshness for speed. Decide how stale a read may be, set expiry to match, and remember that a cold or flushed cache sends everything to the database at once. Try Break it → Empty every cache to see it.'],
      },
    ],
  },
  {
    id: 'replication', title: 'Surviving a zone outage', concept: 'Replication', minutes: 3,
    summary: 'A database in one place is one failure away from an outage.',
    steps: [
      {
        title: 'Lose a zone',
        text: ['Everything is healthy for now. The API runs 14 servers spread over two zones, so it can lose half of them and still cope.', 'Open Break it above the board and choose Lose a zone (USE). The database lives in only one zone, so it dies and takes everything with it.'],
        board: board(
          [U('u', 1, 'Users', 'city-nyc', 100000, 3, 0.9, 10), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'API', { instances: 14 }), N('db', 'sql', 3, 1, 'Postgres', { size: 'L' })],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db')],
        ),
        task: { prompt: 'Take zone USE offline.', done: (c) => (c.chaos.failedAZs ?? []).length > 0, success: 'Everything failed, because the only copy of the data was in that zone.' },
      },
      {
        title: 'Add a standby',
        text: ['Keep the zone offline. Select Postgres and turn on Multi-AZ, which keeps a synchronous standby in another zone.'],
        task: { prompt: 'Get back to 99.9% success with the zone still down.', done: (c) => (c.chaos.failedAZs ?? []).length > 0 && avail(c) >= 0.999, success: 'The standby took over. It costs about twice as much, which is the price of not having this outage.' },
      },
      { title: 'What to remember', text: ['Every component needs an answer to "what if this disappears?". For servers it is more than one instance; for databases it is replicas or Multi-AZ; for whole regions it is a second region.'] },
    ],
  },
  {
    id: 'queues', title: 'Queues absorb spikes', concept: 'Async processing', minutes: 4,
    summary: 'Let the slow part work at its own pace.',
    steps: [
      {
        title: 'A flash sale',
        text: ['At noon traffic jumps six times. Orders are written straight to the database, which cannot keep up, so orders fail during the spike.', 'Press Play and watch around 12:00, or drag the time slider above the board.'],
        board: board(
          [U('u', 1, 'Shoppers', 'city-nyc', 200000, 1, 0.3, 4, 'spike'), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'Shop API', { autoscale: true, instances: 20, minInstances: 20, maxInstances: 200 }), N('db', 'sql', 4, 1, 'Orders DB', { size: 'L' })],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db')],
        ),
      },
      {
        title: 'Queue the writes',
        text: ['Add a Message Queue and Workers. Connect API → Queue (writes only), Queue → Workers, Workers → Orders DB, and set the API → Orders DB connection to Reads only.'],
        task: {
          prompt: 'Route writes through a queue to workers.',
          done: (c) => ofKind(c, 'queue', 'stream').length > 0 && ofKind(c, 'worker').length > 0 && !c.edges.some((e) => e.data?.filter !== 'read' && c.nodes.find((n) => n.id === e.source)?.data.kind === 'app' && c.nodes.find((n) => n.id === e.target)?.data.kind === 'sql'),
          success: 'The API accepts every order instantly; workers drain the queue as fast as the database allows. A backlog during the spike is fine.',
        },
      },
      { title: 'What to remember', text: ['Queues turn "fail now" into "finish a bit later". Use them when the caller does not need the answer right away: orders, emails, thumbnails, reports. Watch backlog age, not just length.'] },
    ],
  },
  {
    id: 'sharding', title: 'Sharding writes', concept: 'Partitioning', minutes: 3,
    summary: 'When one database cannot take the writes, split the data.',
    steps: [
      {
        title: 'Too many writes',
        text: ['Replicas help reads, but every write still goes to one primary. This one is overloaded by game events.'],
        board: board(
          [U('u', 1, 'Players', 'ap-northeast-1', 400000, 2, 0.2, 2), N('lb', 'lb', 1, 1, 'Load Balancer', { region: 'ap-northeast-1' }), N('app', 'app', 2, 1, 'Game API', { region: 'ap-northeast-1', instances: 40 }), N('db', 'sql', 3, 1, 'Events DB', { region: 'ap-northeast-1', size: 'XL' })],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db')],
        ),
      },
      {
        title: 'Split the data',
        text: ['Select the database and raise Shards. Each shard holds part of the keys and takes its share of writes. Or replace it with a NoSQL store, which shards for you.'],
        task: { prompt: 'Get every database under 70% busy.', done: (c) => ofKind(c, 'sql', 'nosql', 'globaldb').length > 0 && ofKind(c, 'sql', 'nosql', 'globaldb').every((n) => util(c, n) < 0.7), success: 'Writes are spread across shards. The cost is that queries across shards get harder, so pick a key that keeps related data together.' },
      },
      { title: 'What to remember', text: ['Shard by the key you look things up by most, such as user id. Watch for hot keys: one celebrity can still overload a single shard, which is where a cache helps.'] },
    ],
  },
  {
    id: 'cdn', title: 'CDNs carry the bytes', concept: 'Content delivery', minutes: 3,
    summary: 'Big files from your own servers are slow and expensive.',
    steps: [
      {
        title: 'Serving video from the origin',
        text: ['Every video byte flows through your servers and out of your region. Look at Per month above the board: most of it is data transfer.'],
        board: board(
          [U('u', 1, 'Viewers', 'city-london', 100000, 1, 1, 3000), N('lb', 'lb', 1, 1, 'Load Balancer', { region: 'us-east-1' }), N('app', 'app', 2, 1, 'Media API', { region: 'us-east-1', instances: 30 }), N('s3', 'storage', 3, 1, 'Videos', { region: 'us-east-1' })],
          [E('u', 'lb'), E('lb', 'app'), E('app', 's3')],
        ),
      },
      {
        title: 'Put a CDN in front',
        text: ['Add a CDN and connect Users → CDN → Videos (object storage). Remove the path through your servers for video.'],
        task: { prompt: 'Serve video through a CDN and get the bill under $400k a month.', done: (c) => ofKind(c, 'cdn').length > 0 && c.result.totals.monthlyCost < 400_000 && avail(c) >= 0.999, success: 'The bill roughly halves: edge locations near viewers answer most requests, and your region sends each file once instead of once per viewer.' },
      },
      { title: 'What to remember', text: ['Anything big and shared, such as images, video, downloads and static pages, belongs on a CDN. Your servers should handle small, personal, dynamic requests.'] },
    ],
  },
  {
    id: 'retries', title: 'Retry storms', concept: 'Resilience', minutes: 4,
    summary: 'Retries help with blips and make overloads much worse.',
    steps: [
      {
        title: 'Three retries on every call',
        text: ['The API retries failed database calls three times. Open Break it above the board and set Traffic to ×2.', 'The database was a little short of capacity; now every failure comes back up to four times, and nearly nothing succeeds.'],
        board: board(
          [U('u', 1, 'Users', 'city-nyc', 150000, 2, 0.8, 5), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'API', { instances: 30 }), N('db', 'sql', 3, 1, 'Postgres', { size: 'L' })],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db', { retries: 3 })],
        ),
      },
      {
        title: 'Break the loop',
        text: ['Click the API → Postgres connection and turn on the circuit breaker, or lower the retries. Keep the surge on.'],
        task: { prompt: 'Turn on the breaker or cut retries to 1 or fewer.', done: (c) => c.edges.every((e) => (e.data?.retries ?? 0) <= 1 || e.data?.breaker), success: 'The breaker stops retrying a target that is mostly failing, so it gets a chance to recover instead of drowning.' },
      },
      { title: 'What to remember', text: ['Retry with backoff and jitter, cap the attempts, and use circuit breakers. Make writes idempotent so a retried request is never applied twice.'] },
    ],
  },
  // ------------------------------------------------------------------ Foundations
  {
    id: 'estimates', title: 'Estimate before you build', concept: 'Capacity planning', minutes: 4, level: 'Beginner',
    summary: 'Turn users into requests per second, and requests into servers, before anything is on fire.',
    outcomes: ['How to turn users into requests per second', 'How many servers a load needs', 'Why you leave headroom'],
    steps: [
      {
        title: 'From users to requests',
        text: [
          'Capacity planning starts with one line of arithmetic: active users × requests each per minute ÷ 60 = requests per second.',
          'Here 600,000 shoppers each make about 2 requests a minute: 600,000 × 2 ÷ 60 = 20,000 requests a second. The API has 4 servers. Each takes about 800 a second at size M, so together they manage 3,200, and most requests fail.',
        ],
        idea: 'Users × requests per minute ÷ 60 = requests per second.',
        board: board(
          [U('u', 1, 'Shoppers', 'city-nyc', 600000, 2, 0.9, 8), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'API', { instances: 4 }), N('db', 'nosql', 3, 1, 'Catalog')],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db')],
        ),
      },
      {
        title: 'Size it with headroom',
        text: [
          '20,000 ÷ 800 = 25 servers would be exactly full, and full is fragile: the next burst, a slow deploy or a lost zone tips it over.',
          'Aim for 50 to 75% busy at the busiest hour. Select the API, set Instances, and watch Busy on its box.',
        ],
        idea: 'Plan for 50–75% busy at peak, not 100%.',
        task: {
          prompt: 'Get the API between 50% and 75% busy with 99.9% success.',
          done: (c) => ofKind(c, 'app').length > 0 && ofKind(c, 'app').every((n) => util(c, n) >= 0.5 && util(c, n) <= 0.75) && avail(c) >= 0.999,
          success: 'That is 34 to 50 servers: room for a burst or a lost zone, without paying for a fleet that sits idle.',
        },
      },
      { title: 'What to remember', text: ['Estimate first: users, requests per second at the peak, data per day. Divide by what one machine handles and add headroom. The Estimate tab under the simulator does this arithmetic for you.'] },
    ],
  },
  // ------------------------------------------------------------------ Data
  {
    id: 'replicas', title: 'Read replicas', concept: 'Replication', minutes: 3, level: 'Intermediate',
    summary: 'Copies of the database share the reads. Writes still have one home.',
    outcomes: ['When a read replica helps and when a cache is better', 'Why replicas do nothing for writes', 'What replication lag means for users'],
    steps: [
      {
        title: 'Too many reads for one database',
        text: [
          'These are account pages. Each is read a few times and changes often, so a cache would miss most of the time. 95% of requests are reads, and every one lands on a single Postgres server that is past its limit.',
        ],
        idea: 'When reads are varied and fresh, a cache misses; spread them instead.',
        board: board(
          [U('u', 1, 'Account holders', 'city-nyc', 600000, 1, 0.95, 6), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'Accounts API', { instances: 16 }), N('db', 'sql', 3, 1, 'Postgres', { size: 'L' })],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db')],
        ),
      },
      {
        title: 'Add a replica',
        text: ['Select Postgres and raise Replicas. Each replica is a full copy kept up to date from the primary, and it can serve reads.'],
        idea: 'Each replica adds read capacity; every write still goes to the primary.',
        task: {
          prompt: 'Add replicas until Postgres is under 70% busy, with 99.9% success.',
          done: (c) => ofKind(c, 'sql').length > 0 && ofKind(c, 'sql').every((n) => n.data.config.replicas >= 1 && util(c, n) < 0.7) && avail(c) >= 0.999,
          success: 'The reads are shared across copies. A replica can also take over if the primary fails, which is why most production databases have one anyway.',
        },
      },
      { title: 'What to remember', text: ['Replicas copy changes a moment after they happen. A user who saves a setting and reloads may read a replica that has not caught up yet. Send that user\'s next read to the primary, or accept a second of staleness. And replicas never help with writes: for that you shard.'] },
    ],
  },
  {
    id: 'consistency', title: 'Strong or eventual?', concept: 'Consistency', minutes: 4, level: 'Advanced',
    summary: 'Agreeing across continents takes round trips. Decide which data really needs it.',
    outcomes: ['Why strong consistency makes global writes slow', 'Which data can be eventually consistent', 'How to decide per kind of data'],
    steps: [
      {
        title: 'Every like waits for a vote',
        text: [
          'Users in New York, London and Singapore like and follow each other. The data lives in a global database set to strong consistency, so every write waits until replicas in other regions agree on it.',
          'Look at p99: the slowest requests are the writes, waiting on those cross-ocean round trips.',
        ],
        idea: 'Strong consistency across regions means every write waits for other regions.',
        board: board(
          [
            U('us', 0, 'Users · New York', 'city-nyc', 300000, 3, 0.7, 2), U('eu', 1.1, 'Users · London', 'city-london', 200000, 3, 0.7, 2), U('as', 2.2, 'Users · Singapore', 'ap-southeast-1', 200000, 3, 0.7, 2),
            N('dns', 'dns', 1, 1.1, 'GeoDNS'),
            N('a1', 'app', 2, -0.2, 'API · US', { region: 'us-east-1', instances: 30 }), N('a2', 'app', 2, 1.1, 'API · EU', { region: 'eu-west-1', instances: 20 }), N('a3', 'app', 2, 2.4, 'API · Asia', { region: 'ap-southeast-1', instances: 20 }),
            N('db', 'globaldb', 3, 1.1, 'Likes and follows', { consistency: 'strong' }),
          ],
          [E('us', 'dns'), E('eu', 'dns'), E('as', 'dns'), E('dns', 'a1'), E('dns', 'a2'), E('dns', 'a3'), E('a1', 'db'), E('a2', 'db'), E('a3', 'db')],
        ),
      },
      {
        title: 'Does a like need a vote?',
        text: [
          'If a like shows up in Singapore half a second after it happened in London, nobody is hurt. Select the database and set Consistency to Eventual: each region accepts writes locally and shares them in the background.',
        ],
        idea: 'Likes, views and feeds tolerate a little delay; balances and stock counts do not.',
        task: {
          prompt: 'Make the likes database eventually consistent and get p99 under 200 ms.',
          done: (c) => ofKind(c, 'globaldb').length > 0 && ofKind(c, 'globaldb').every((n) => n.data.config.consistency === 'eventual') && p99(c) < 200 && avail(c) >= 0.999,
          success: 'Writes now finish in the user\'s own region. The price: for a moment, two regions can show different like counts.',
        },
      },
      { title: 'What to remember', text: ['Choose consistency per kind of data, not per company. Money, stock levels and unique usernames need strong consistency, so pay the latency there. Counters, feeds, likes and presence can be eventual. Many systems keep both: a small strongly consistent store for the critical records, and fast eventual stores for everything else.'] },
    ],
  },
  // ------------------------------------------------------------------ Reliability
  {
    id: 'region', title: 'Losing a whole region', concept: 'Multi-region', minutes: 5, level: 'Advanced',
    summary: 'Zones protect you from a building failing. Regions protect you from a city-sized outage.',
    outcomes: ['What a regional outage takes down', 'How GeoDNS fails users over', 'Why the data has to be in both places first'],
    steps: [
      {
        title: 'Lose the region',
        text: [
          'Everything runs in N. Virginia (us-east-1). The data is already in a global database, copied to several regions.',
          'Open Break it above the board and choose Lose the region for N. Virginia. Every request fails, even though the data is safe elsewhere.',
        ],
        idea: 'Multi-AZ survives a building; only a second region survives a region.',
        board: board(
          [U('u', 1, 'Users', 'city-nyc', 300000, 2, 0.9, 8), N('dns', 'dns', 1, 1, 'GeoDNS'), N('lb', 'lb', 2, 1, 'LB · Virginia', { region: 'us-east-1' }), N('app', 'app', 3, 1, 'API · Virginia', { region: 'us-east-1', instances: 18 }), N('db', 'globaldb', 4, 1, 'Global DB', { consistency: 'eventual' })],
          [E('u', 'dns'), E('dns', 'lb'), E('lb', 'app'), E('app', 'db')],
        ),
        task: { prompt: 'Take the N. Virginia region offline.', done: (c) => c.chaos.failedRegions.length > 0, success: 'All requests fail: the only servers that can answer were in the lost region.' },
      },
      {
        title: 'Stand up a second region',
        text: [
          'Keep the region down. Add a Load Balancer and App Servers, set both to Oregon (us-west-2), and give the servers 18 instances like the first region (or turn on Autoscaling).',
          'Connect GeoDNS → new Load Balancer → new App Servers → Global DB. GeoDNS sends each user to the nearest healthy region, so New York now goes to Oregon.',
        ],
        idea: 'GeoDNS health checks move users to the nearest region that still answers.',
        task: {
          prompt: 'Get back to 99.9% success with N. Virginia still down.',
          done: (c) => c.chaos.failedRegions.length > 0 && new Set(ofKind(c, 'app', 'container', 'k8s').map((n) => n.data.config.region)).size >= 2 && avail(c) >= 0.999,
          success: 'Users are served from Oregon. New York requests take about 35 ms longer on average, which is the price of staying up.',
        },
      },
      { title: 'What to remember', text: ['A second region only helps if the data is already there, the servers can take the full load, and you practise failing over. Active-active, both regions always serving, is safest because the second region is known to work. Active-passive is cheaper but can surprise you on the day.'] },
    ],
  },
  {
    id: 'slowdeps', title: 'Don\'t wait for slow work', concept: 'Async processing', minutes: 4, level: 'Intermediate',
    summary: 'A slow provider makes every request slow, unless the user does not have to wait for it.',
    outcomes: ['How one slow dependency sets your p99', 'Which work can happen after the response', 'How to size workers so the backlog stays short'],
    steps: [
      {
        title: 'The email provider is slow today',
        text: [
          'Every order sends a receipt email before the API answers. The email provider takes about 900 ms, so every order waits about a second for an email the customer will read later.',
        ],
        idea: 'Your p99 is at least as slow as the slowest thing you wait for.',
        board: board(
          [U('u', 1, 'Shoppers', 'city-nyc', 60000, 1, 0.8, 4), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'Checkout API', { instances: 3 }), N('db', 'sql', 3, 0.2, 'Orders DB', { multiAz: true }), N('mail', 'notify', 3, 1.8, 'Email provider', { latencyMs: 900, unitCost: 0.1 })],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db'), E('app', 'mail', { filter: 'write' })],
        ),
      },
      {
        title: 'Send it later',
        text: [
          'Add a Message Queue and Workers. Connect Checkout API → Queue and set that connection to carry Writes only. Then connect Queue → Workers and Workers → Email provider, and delete the direct connection from the API to the email provider.',
          'About 200 orders a second need an email. Each worker handles about 300 a second at size M, so the default two keep up; watch the queue\'s backlog to be sure.',
        ],
        idea: 'If the user does not need the result now, put the work on a queue.',
        task: {
          prompt: 'Get p99 under 300 ms, still send every email, and keep the queue under a minute behind.',
          done: (c) => {
            const mail = ofKind(c, 'notify', 'external')
            const direct = c.edges.some((e) => ['app', 'container'].includes(c.nodes.find((n) => n.id === e.source)?.data.kind ?? '') && mail.some((m) => m.id === e.target))
            return mail.length > 0 && !direct && mail.every((m) => (c.result.nodes[m.id]?.servedRps ?? 0) > 0) && p99(c) < 300 && avail(c) >= 0.999 && c.result.totals.maxBacklogSec < 60
          },
          success: 'Checkout answers in milliseconds; the receipt arrives a moment later. If the provider has an outage, emails wait in the queue instead of failing orders.',
        },
      },
      { title: 'What to remember', text: ['Ask of every call: does the user need this answer to continue? Emails, thumbnails, search indexing and analytics can wait. Payments usually cannot, so there you set a short timeout, retry carefully and show a clear message. Workers must keep up on average, so watch how old the oldest message is.'] },
    ],
  },
  // ------------------------------------------------------------------ Async and edge
  {
    id: 'fanout', title: 'Fan out with events', concept: 'Pub/sub', minutes: 4, level: 'Intermediate',
    summary: 'Publish one event and let every interested service react, instead of calling each one.',
    outcomes: ['Why calling services one by one adds up their latency and failures', 'How a pub/sub topic decouples them', 'How to add a new consumer without touching the producer'],
    steps: [
      {
        title: 'One order, three calls',
        text: [
          'When an order is placed, the API calls the email service, the search indexer and analytics, and waits for all three. Their times add up on every order.',
          'Select Analytics and press Take it down. Orders start failing, because of a dashboard.',
        ],
        idea: 'Calling services in turn adds their latencies and multiplies their failure rates.',
        board: board(
          [
            U('u', 1, 'Shoppers', 'city-nyc', 120000, 1, 0.6, 4), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'Orders API', { instances: 6 }), N('db', 'sql', 3, -0.2, 'Orders DB', { multiAz: true }),
            N('mail', 'app', 4, 0.4, 'Email service', { instances: 3, latencyMs: 120 }), N('idx', 'app', 4, 1.7, 'Search indexer', { instances: 3, latencyMs: 150 }), N('an', 'app', 4, 3.0, 'Analytics', { instances: 3, latencyMs: 200 }),
          ],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db'), E('app', 'mail', { mode: 'all', filter: 'write' }), E('app', 'idx', { mode: 'all', filter: 'write' }), E('app', 'an', { mode: 'all', filter: 'write' })],
        ),
        task: { prompt: 'Take the Analytics service down.', done: (c) => c.chaos.failedNodes.some((id) => c.nodes.find((n) => n.id === id)?.data.label === 'Analytics'), success: 'Every order now fails, though analytics has nothing to do with taking money.' },
      },
      {
        title: 'Publish an event',
        text: [
          'Leave Analytics down. Add a Pub/Sub Topic and connect Orders API → Topic. Connect the Topic to each of the three services and set each of those connections to Every request, so all of them get every event.',
          'Delete the three direct connections from the API.',
        ],
        idea: 'A topic delivers each event to every subscriber; the publisher does not wait for them.',
        task: {
          prompt: 'Use a topic so orders succeed at 99.9% with Analytics still down, and p99 is under 150 ms.',
          done: (c) => ofKind(c, 'pubsub').length > 0 && c.chaos.failedNodes.length > 0 && avail(c) >= 0.999 && p99(c) < 150,
          success: 'Orders no longer wait for anyone. When Analytics comes back it catches up, and a fourth service can subscribe without the API changing at all.',
        },
      },
      { title: 'What to remember', text: ['Events describe what happened ("order placed"), not what to do next. Each consumer decides how to react and keeps its own pace. The trade-off: no single place shows the whole flow, so give events IDs and trace them, and make consumers safe to run twice.'] },
    ],
  },
  // ------------------------------------------------------------------ Compute and cost
  {
    id: 'functions', title: 'Functions and cold starts', concept: 'Serverless', minutes: 3, level: 'Intermediate',
    summary: 'Functions cost nothing when idle, but a new instance needs a moment to wake up.',
    outcomes: ['What a cold start is and when it hurts', 'When functions are cheaper than servers', 'How to choose between them'],
    steps: [
      {
        title: 'Fast on average, slow at the tail',
        text: [
          'This API runs on functions. Most requests are quick, but when the platform starts a new instance it loads code and opens connections first. That cold start adds a few hundred milliseconds to the unlucky requests, and they set the p99.',
        ],
        idea: 'Cold starts are rare, so they barely move the average, but they decide the p99.',
        board: board(
          [U('u', 1, 'Users', 'city-nyc', 30000, 1, 0.8, 4), N('gw', 'gateway', 1, 1, 'API Gateway'), N('fn', 'serverless', 2, 1, 'API functions'), N('db', 'nosql', 3, 1, 'Data')],
          [E('u', 'gw'), E('gw', 'fn'), E('fn', 'db')],
        ),
      },
      {
        title: 'Always-warm containers',
        text: ['Replace the functions with Containers: add Containers, connect API Gateway → Containers → Data, and delete the functions. Containers stay running, so no request waits for a start.'],
        idea: 'Steady, latency-sensitive traffic suits servers that stay warm.',
        task: {
          prompt: 'Serve the API from warm containers and get p99 under 200 ms.',
          done: (c) => ofKind(c, 'serverless').length === 0 && ofKind(c, 'container', 'app', 'k8s').length > 0 && p99(c) < 200 && avail(c) >= 0.999,
          success: 'The tail is gone. Check Per month too: at this steady traffic two small containers cost less than paying per request did.',
        },
      },
      { title: 'What to remember', text: ['Functions shine for spiky or low traffic, background jobs and glue code: you pay per request and nothing when idle. For steady traffic with tight latency goals, warm servers or containers are usually faster and often cheaper. Provisioned concurrency, which keeps some functions warm for a fee, sits in between.'] },
    ],
  },
  {
    id: 'daycost', title: 'Pay for the day, not the peak', concept: 'Autoscaling', minutes: 3, level: 'Beginner',
    summary: 'Traffic follows the sun. A fleet sized for the afternoon peak sits idle all night.',
    outcomes: ['Why fixed fleets waste money', 'How minimum and maximum instances bound autoscaling', 'Why the maximum must still cover the peak'],
    steps: [
      {
        title: 'Sized for the peak, all day long',
        text: [
          'Traffic peaks around 16:00 at about 25,000 requests a second, and drops to under a third of that at 04:00. The API runs 45 servers all day, enough for the peak.',
          'Drag the time slider to 04:00 and look at how busy the API is: mostly idle, and you still pay for all 45 servers.',
        ],
        idea: 'A fixed fleet is either too small at the peak or wasted the rest of the day.',
        board: board(
          [U('u', 1, 'Users', 'city-nyc', 1500000, 1, 0.9, 6, 'daily'), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'API', { instances: 45 }), N('db', 'nosql', 3, 1, 'Data', { shards: 8 })],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db')],
        ),
      },
      {
        title: 'Let it follow the traffic',
        text: [
          'Select the API, turn on Autoscaling, set Min instances to 12 and Max instances to 45. It adds servers when they get busy and removes them when they are quiet.',
          'The maximum matters: the default of 20 cannot carry the 16:00 peak.',
        ],
        idea: 'Min covers the quiet hours; max must still cover the busiest hour.',
        task: {
          prompt: 'Autoscale the API with a minimum of 20 or fewer, and keep 99.9% success.',
          done: (c) => ofKind(c, 'app').length > 0 && ofKind(c, 'app').every((n) => n.data.config.autoscale && n.data.config.minInstances <= 20) && avail(c) >= 0.999,
          success: 'Play the day and watch the API: it shrinks to about a dozen servers at night and grows back for the afternoon. Averaged over the day its servers cost about a quarter less, and users notice nothing.',
        },
      },
      { title: 'What to remember', text: ['Autoscale anything stateless. Set the minimum for the quiet hours plus a margin, and the maximum above your real peak. Scaling takes a minute or two, so for a known spike, such as a sale starting at noon, raise the minimum beforehand.'] },
    ],
  },
  {
    id: 'bill', title: 'Cut the bill, keep the system', concept: 'Cost', minutes: 4, level: 'Intermediate',
    summary: 'The same design can cost much less with the right pricing for each part.',
    outcomes: ['What reserved capacity is and when it pays off', 'Why queue workers can run on spot instances', 'How ARM instances save money'],
    steps: [
      {
        title: 'Everything at list price',
        text: [
          'This system runs around the clock at steady load, and every part is on-demand: the most flexible and most expensive way to pay. Open the Cost tab under the simulator later to see the same advice for your own designs.',
        ],
        idea: 'On-demand is for load you cannot predict; most baseline load is predictable.',
        board: board(
          [
            U('u', 1, 'Users', 'city-nyc', 900000, 1, 0.95, 1), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'API', { instances: 13, size: 'L' }),
            N('q', 'queue', 3, 2, 'Jobs'), N('w', 'worker', 4, 2, 'Workers', { instances: 6, size: 'L' }), N('db', 'sql', 4, 0.6, 'Postgres', { size: 'XL', multiAz: true, replicas: 1 }),
          ],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db', { filter: 'read' }), E('app', 'q', { filter: 'write' }), E('q', 'w'), E('w', 'db')],
        ),
      },
      {
        title: 'Pay less for the same machines',
        text: [
          'Select each part and use its Pricing setting. Reserve the API and Postgres: they run all day, and a one-year commitment is about 40% cheaper.',
          'Put the Workers on Spot: spare capacity at about 70% off that can be taken back at short notice, which is fine for jobs a queue will hand to someone else. ARM instances save about 20% more.',
        ],
        idea: 'Reserve the always-on baseline, use spot for interruptible work.',
        task: {
          prompt: `Cut the monthly bill under ${fmtK(BILL_TARGET)} a month with 99.9% success and the queue under a minute behind.`,
          done: (c) => c.result.totals.monthlyCost < BILL_TARGET && avail(c) >= 0.999 && c.result.totals.maxBacklogSec < 60,
          success: 'Same servers, same speed, a much smaller bill. Nothing about the architecture changed, only how you pay for it.',
        },
      },
      { title: 'What to remember', text: ['Look at cost by part and ask how each one runs: always on (reserve it), interruptible (spot), or bursty (autoscale or functions). Data transfer and managed databases are often the biggest lines, so check them before shaving compute.'] },
    ],
  },
]

// ---------------------------------------------------------------- course structure
const META: Record<string, { level: Lesson['level']; outcomes: string[]; ideas: (string | undefined)[] }> = {
  latency: {
    level: 'Beginner',
    outcomes: ['Why distance adds latency, however fast the server is', 'Roughly how many milliseconds an ocean costs', 'Why compute and data should sit near users'],
    ideas: ['Every request is a round trip. Light in fibre covers about 100 km per millisecond there and back.', 'Moving the servers is often the biggest speed-up you can make.', undefined],
  },
  scaling: {
    level: 'Beginner',
    outcomes: ['What a single server can and cannot carry', 'What a load balancer does', 'Why stateless servers make scaling easy'],
    ideas: ['A server has a ceiling. Past it, requests queue up and then get dropped.', 'Scale out: more identical servers behind a load balancer.', undefined],
  },
  caching: {
    level: 'Beginner',
    outcomes: ['How a cache takes load off a database', 'Why the hit rate is the number to watch', 'What happens when a cache goes cold'],
    ideas: ['Read-heavy data is usually asked for again and again.', 'A cache answers repeated reads from memory in about a millisecond.', undefined],
  },
  replication: {
    level: 'Intermediate',
    outcomes: ['What an availability zone is', 'How a standby keeps a database up', 'What redundancy costs'],
    ideas: ['One copy of anything is a single point of failure.', 'A synchronous standby in another zone takes over in seconds.', undefined],
  },
  queues: {
    level: 'Intermediate',
    outcomes: ['How a queue turns a spike into a backlog', 'When work can be done later', 'Why backlog age matters more than length'],
    ideas: ['Spikes are short. Databases cannot grow in seconds.', 'Accept now, process soon: the queue absorbs the burst.', undefined],
  },
  sharding: {
    level: 'Intermediate',
    outcomes: ['Why replicas do not help writes', 'How sharding spreads writes', 'How to pick a shard key'],
    ideas: ['Every write goes to the primary, however many replicas you add.', 'Split the data so each shard takes a share of the writes.', undefined],
  },
  cdn: {
    level: 'Beginner',
    outcomes: ['Why big files should not come from your servers', 'How a CDN cuts both latency and cost', 'What belongs on a CDN'],
    ideas: ['Data transfer out of the cloud is billed per gigabyte, and video is a lot of gigabytes.', 'Edge locations near viewers serve the copies; your origin sends each file once.', undefined],
  },
  retries: {
    level: 'Advanced',
    outcomes: ['How retries multiply load on a struggling service', 'What a circuit breaker does', 'How to retry safely'],
    ideas: ['Each retry is another request on a target that is already failing.', 'A breaker stops calling a target that is mostly failing, so it can recover.', undefined],
  },
}
for (const l of LESSONS) {
  const m = META[l.id]
  if (!m) continue
  l.level ??= m.level
  l.outcomes ??= m.outcomes
  l.steps.forEach((s, i) => (s.idea ??= m.ideas[i]))
}

export const MODULES: Module[] = [
  { id: 'foundations', title: 'Foundations', color: '--cat-traffic', lessons: ['latency', 'scaling', 'estimates'] },
  { id: 'data', title: 'Data', color: '--cat-data', lessons: ['caching', 'replicas', 'sharding', 'consistency'] },
  { id: 'reliability', title: 'Reliability', color: '--cat-messaging', lessons: ['replication', 'region', 'slowdeps', 'retries'] },
  { id: 'async', title: 'Async and edge', color: '--cat-edge', lessons: ['queues', 'fanout', 'cdn'] },
  { id: 'cost', title: 'Compute and cost', color: '--cat-compute', lessons: ['functions', 'daycost', 'bill'] },
]

export const lessonModule = (id: string) => MODULES.find((m) => m.lessons.includes(id))
export const LESSON_ORDER = MODULES.flatMap((m) => m.lessons)
