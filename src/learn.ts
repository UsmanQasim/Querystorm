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
/** the URL shortener's cost target, calibrated in lessons.test.ts */
export const SHORTENER_TARGET = 7_500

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
  // ------------------------------------------------------------------ more foundations
  {
    id: 'request', title: 'Follow one request', concept: 'Request path', minutes: 4, level: 'Beginner',
    summary: 'What happens between a tap on a phone and the answer coming back, one hop at a time.',
    outcomes: ['The usual hops a web request passes through', 'Why every hop adds time', 'Why the closest answer is the fastest'],
    steps: [
      {
        title: 'One tap, six hops',
        text: [
          'GeoDNS turns the name into the address of the nearest entry point. The CDN answers what it can from an edge location near the user. The load balancer picks a healthy server. The API runs your code. Redis answers repeated reads from memory. Postgres is the source of truth.',
          'Click each box to see what it is doing. The numbers on the connections show how many requests take each hop and how long it takes.',
        ],
        idea: 'A request is a chain of hops; its latency is the sum of the hops it takes.',
        board: board(
          [
            U('u', 1, 'Users', 'city-nyc', 300000, 2, 0.95, 20), N('dns', 'dns', 1, 1, 'GeoDNS'), N('cdn', 'cdn', 2, 1, 'CDN', { hitRate: 0.3 }), N('lb', 'lb', 3, 1, 'Load Balancer'),
            N('app', 'app', 4, 1, 'API', { instances: 12 }), N('c', 'cache', 5, 0.4, 'Redis', { hitRate: 0.6 }), N('db', 'sql', 5, 1.6, 'Postgres', { size: 'XL', multiAz: true }),
          ],
          [E('u', 'dns'), E('dns', 'cdn'), E('cdn', 'lb'), E('lb', 'app'), E('app', 'c', { filter: 'read' }), E('c', 'db'), E('app', 'db', { filter: 'write' })],
        ),
      },
      {
        title: 'Answer closer to the user',
        text: [
          'Most of these reads are the same popular pages. Every one that misses the CDN travels all the way to your region, and every one that misses Redis waits for Postgres.',
          'Select the CDN and raise what it answers at the edge to 70%, then select Redis and raise its hit rate to 95%.',
        ],
        idea: 'The fastest hop is the one a request never has to take.',
        task: {
          prompt: 'Get the CDN to 70% or more and Redis to 95% or more, and p99 under 120 ms.',
          done: (c) => ofKind(c, 'cdn').every((n) => n.data.config.hitRate >= 0.7) && ofKind(c, 'cache').every((n) => n.data.config.hitRate >= 0.95) && ofKind(c, 'cdn', 'cache').length >= 2 && p99(c) < 120,
          success: 'Most requests now stop at the edge or in memory. Postgres sees a trickle, and users wait a fraction of the time.',
        },
      },
      { title: 'What to remember', text: ['When something is slow, follow the request: where does it go, how long does each hop take, and which hops could be skipped? Real hit rates depend on how much of your data is popular and how long it can be stale, so you earn them, you do not set them.'] },
    ],
  },
  {
    id: 'vertical', title: 'Bigger box or more boxes?', concept: 'Scaling up vs out', minutes: 4, level: 'Beginner',
    summary: 'You can buy a bigger server only so many times. More servers have no such ceiling, and survive losing one.',
    outcomes: ['The difference between scaling up and scaling out', 'Why the biggest box is still a ceiling', 'Why one server is a single point of failure'],
    steps: [
      {
        title: 'The biggest box we have',
        text: ['The API already runs on one XL server, the largest size there is, and it is still past its limit. Scaling up has run out.'],
        idea: 'Scaling up is simple until you hit the largest size, and then it stops.',
        board: board(
          [U('u', 1, 'Users', 'city-nyc', 120000, 2, 0.9, 6), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'API', { instances: 1, size: 'XL' }), N('db', 'nosql', 3, 1, 'Data')],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db')],
        ),
      },
      {
        title: 'Scale out instead',
        text: ['Select the API. Set its size to L and its instances to 6. Six L servers have more capacity than one XL, and the load balancer spreads requests across them.'],
        idea: 'Several medium servers beat one huge one: more capacity, and no single point of failure.',
        task: {
          prompt: 'Run the API on several servers, under 75% busy, with 99.9% success.',
          done: (c) => ofKind(c, 'app').every((n) => n.data.config.instances >= 2 && util(c, n) <= 0.75) && avail(c) >= 0.999,
          success: 'Same traffic, plenty of room. Adding capacity is now a matter of changing one number.',
        },
      },
      {
        title: 'Now lose a zone',
        text: ['Open Break it and choose Lose a zone (USE). The servers are spread across two zones, so half of them go with it. If you have enough left, nobody notices; if not, add instances until you do.'],
        idea: 'Plan capacity so that losing a zone still leaves enough.',
        task: {
          prompt: 'Keep 99.9% success with a zone down.',
          done: (c) => (c.chaos.failedAZs ?? []).length > 0 && avail(c) >= 0.999,
          success: 'Half the servers are gone and users are still fine. With one big server, this outage would have taken everything down.',
        },
      },
      { title: 'What to remember', text: ['Scale up for things that are hard to split, such as a database primary, and scale out everything you can. Keep servers stateless so any of them can take any request, and size the fleet so that losing a zone still leaves enough.'] },
    ],
  },
  // ------------------------------------------------------------------ more data
  {
    id: 'search', title: 'Search needs its own index', concept: 'Search', minutes: 4, level: 'Intermediate',
    summary: 'A database can find a row by its key in a millisecond. Finding every product that mentions "blue" is a different job.',
    outcomes: ['Why text search overloads a normal database', 'What a search index does differently', 'How the index is kept up to date'],
    steps: [
      {
        title: 'Search queries scan everything',
        text: [
          'Shoppers search the catalogue, and every search runs a "contains these words" query against Postgres. There is no key to look up, so the database reads row after row. It is past its limit, and orders, which also need the database, suffer too.',
        ],
        idea: 'Databases are fast at exact lookups; free-text search needs a different kind of index.',
        board: board(
          [U('u', 1, 'Shoppers', 'city-nyc', 300000, 1, 0.95, 8), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'Shop API', { instances: 10 }), N('db', 'sql', 3, 1, 'Postgres', { size: 'M', multiAz: true })],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db')],
        ),
      },
      {
        title: 'Add a search cluster',
        text: [
          'Add a Search Cluster. Connect Shop API → Search Cluster and set that connection to Reads only. Set Shop API → Postgres to Writes only, so orders and edits still go to the database.',
          'Each search node handles about 600 queries a second at size M, so give the cluster about 10 nodes, or turn on Autoscaling.',
        ],
        idea: 'An inverted index maps every word to the documents that contain it, so a search reads only matching items.',
        task: {
          prompt: 'Serve searches from the cluster, get Postgres under 50% busy, and keep 99.9% success.',
          done: (c) => ofKind(c, 'search').some((n) => (c.result.nodes[n.id]?.servedRps ?? 0) > 0) && ofKind(c, 'sql').every((n) => util(c, n) < 0.5) && avail(c) >= 0.999,
          success: 'Searches are answered from the index, and the database only handles orders and changes.',
        },
      },
      { title: 'What to remember', text: ['The database stays the source of truth; the search index is a copy built for searching. Something has to keep it up to date: usually a change stream from the database, or the app writing to both. Expect the index to lag a second or two behind, and say so where it matters.'] },
    ],
  },
  // ------------------------------------------------------------------ more reliability
  {
    id: 'ratelimit', title: 'Rate limits protect everyone', concept: 'Rate limiting', minutes: 4, level: 'Intermediate',
    summary: 'One greedy client can use up capacity meant for everyone else, unless each client gets a budget.',
    outcomes: ['How one client can starve the rest', 'What a rate limiter does', 'Why limits are per client, not global'],
    steps: [
      {
        title: 'A scraper moves in',
        text: [
          'Real shoppers send about 1,700 requests a second. A scraper is sending 12,000 more, all to the same API. The servers cannot tell them apart, so they drop requests from both, and real shoppers see errors.',
          'Look at Succeeding on the Shoppers box.',
        ],
        idea: 'Without limits, the loudest client decides who gets served.',
        board: board(
          [U('u', 0.4, 'Shoppers', 'city-nyc', 100000, 1, 0.9, 6), U('bot', 1.6, 'Scraper bots', 'us-west-2', 2000, 360, 1, 2), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'Shop API', { instances: 6 }), N('db', 'nosql', 3, 1, 'Catalogue')],
          [E('u', 'lb'), E('bot', 'lb'), E('lb', 'app'), E('app', 'db')],
        ),
      },
      {
        title: 'Give the scraper a budget',
        text: [
          'Add a Rate Limiter. Connect Scraper bots → Rate Limiter → Load Balancer, delete the direct connection from the bots, and set the limiter\'s limit to 500 requests a second.',
          'A real limiter counts requests per API key or IP address, so every client gets its own budget. Here the scraper has its own path so you can see its budget at work.',
        ],
        idea: 'A rate limiter answers "too many requests" quickly and cheaply, before the work reaches your servers.',
        task: {
          prompt: 'Get Shoppers back to 99.9% succeeding while the scraper is limited.',
          done: (c) => ofKind(c, 'ratelimiter').length > 0 && (() => {
            const u = c.nodes.find((n) => n.data.kind === 'client' && n.data.label === 'Shoppers')
            return !!u && (c.result.nodes[u.id]?.success ?? 0) >= 0.999
          })(),
          success: 'The scraper gets its 500 a second and a polite "429 Too Many Requests" for the rest. Shoppers no longer notice it.',
        },
      },
      { title: 'What to remember', text: ['Limit per client (API key, user or IP), close to the edge, and tell clients when to try again (the Retry-After header). Pair limits with autoscaling: limits stop abuse, autoscaling handles honest growth.'] },
    ],
  },
  // ------------------------------------------------------------------ more async
  {
    id: 'streams', title: 'Count with a stream', concept: 'Stream processing', minutes: 5, level: 'Intermediate',
    summary: 'Thirty thousand clicks a second do not need thirty thousand database writes. They need a running total.',
    outcomes: ['Why one write per event overloads a database', 'What an event stream and a stream processor do', 'How partitions (shards) set a stream\'s capacity'],
    steps: [
      {
        title: 'One row update per click',
        text: [
          'Every click on an ad updates a counter row in Postgres: about 30,000 writes a second. Even the biggest database cannot take that, so clicks are lost and advertisers are billed wrongly.',
        ],
        idea: 'Writing every event straight to a database ties your peak to the database\'s write limit.',
        board: board(
          [U('u', 1, 'Ad viewers', 'city-nyc', 600000, 3, 0, 1), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'Click API', { instances: 50 }), N('db', 'sql', 3, 1, 'Counters', { size: 'XL', multiAz: true })],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db')],
        ),
      },
      {
        title: 'Stream, aggregate, write totals',
        text: [
          'Add an Event Stream and a Stream Processor. Connect Click API → Event Stream → Stream Processor → Counters, and delete Click API → Counters.',
          'A stream takes about 1,000 events a second per shard, so set its Shards to 40. Give the processor 10 processing units. It adds up clicks per ad and writes one total every second.',
        ],
        idea: 'A stream processor turns a flood of events into a trickle of totals.',
        task: {
          prompt: 'Get Counters under 50% busy with every click counted (99.9% success).',
          done: (c) => ofKind(c, 'streamproc').length > 0 && ofKind(c, 'sql').every((n) => util(c, n) < 0.5) && avail(c) >= 0.999,
          success: 'The database now gets one write per ad per second instead of one per click, and the raw events are kept in the stream to replay if a total is ever wrong.',
        },
      },
      { title: 'What to remember', text: ['Streams keep events in order per shard and let several consumers read them at their own pace: one for totals, one for fraud checks, one to archive. Choose the shard key carefully (ad ID here) so related events stay together, and size shards for the peak.'] },
    ],
  },
  // ------------------------------------------------------------------ whole systems
  {
    id: 'build-shortener', title: 'Build a URL shortener', concept: 'Whole system', minutes: 12, level: 'Intermediate',
    summary: 'From one server to a design that is fast, survives a zone outage and costs what it should, in five moves.',
    outcomes: ['How to grow a design one bottleneck at a time', 'Where caching pays off in a read-heavy system', 'How to check resilience and cost before calling it done'],
    steps: [
      {
        title: 'The brief',
        text: [
          'People click short links: about 20,000 redirects a second at peak, and almost no new links. Every redirect looks up one code and returns one URL.',
          'Right now it is one server and one database. Almost everything fails. You will fix it one bottleneck at a time.',
        ],
        idea: 'Read-heavy, tiny records, simple lookups: this design is all about the read path.',
        board: board(
          [U('u', 1, 'People clicking links', 'city-nyc', 600000, 2, 0.99, 1), N('app', 'app', 1, 1, 'Redirect API', { instances: 1 }), N('db', 'sql', 2, 1, 'Links DB', { size: 'L' })],
          [E('u', 'app'), E('app', 'db')],
        ),
      },
      {
        title: '1. More servers',
        text: ['Add a Load Balancer between the users and the API (Users → Load Balancer → Redirect API), and give the API enough servers, or turn on Autoscaling with a high enough maximum.'],
        idea: 'Fix the first bottleneck; the next one will show itself.',
        task: {
          prompt: 'Get the API under 75% busy behind a load balancer.',
          done: (c) => ofKind(c, 'lb', 'gateway').length > 0 && ofKind(c, 'app').every((n) => util(c, n) <= 0.75) && !c.edges.some((e) => c.nodes.find((n) => n.id === e.source)?.data.kind === 'client' && c.nodes.find((n) => n.id === e.target)?.data.kind === 'app'),
          success: 'The servers are fine now, but look at the database: it is the next bottleneck.',
        },
      },
      {
        title: '2. Cache the hot links',
        text: ['A few popular links get most of the clicks. Add a Redis cache: Redirect API → Redis (Reads only) → Links DB, and set Redirect API → Links DB to Writes only.'],
        idea: 'In a read-heavy system, the cache is where most of the work happens.',
        task: {
          prompt: 'Get the database under 60% busy with 99.9% success.',
          done: (c) => ofKind(c, 'cache').length > 0 && ofKind(c, 'sql').every((n) => util(c, n) < 0.6) && avail(c) >= 0.999,
          success: 'Most redirects never reach the database now. Time to see what happens when something breaks.',
        },
      },
      {
        title: '3. Lose a zone',
        text: ['Open Break it and choose Lose a zone. See which part takes everything down with it.'],
        task: { prompt: 'Take a zone offline.', done: (c) => (c.chaos.failedAZs ?? []).length > 0, success: 'The database had only one copy, in the zone that just went away.' },
      },
      {
        title: '4. Survive it',
        text: ['Keep the zone down. Turn on Multi-AZ for the database. Check that the API still has enough servers with half of them gone, and add some if not.'],
        idea: 'Every part needs an answer to "what if this disappears?"',
        task: {
          prompt: 'Get back to 99.9% success with the zone still down.',
          done: (c) => (c.chaos.failedAZs ?? []).length > 0 && avail(c) >= 0.999,
          success: 'A zone outage is now a non-event. Bring the zone back (Break it → Fix everything) for the last step.',
        },
      },
      {
        title: '5. Pay the right price',
        text: [
          'With the zone back, look at Per month. The servers and the database run all day at a steady load, so reserve them (Pricing → Reserved). ARM instances save a little more.',
        ],
        idea: 'Correct first, resilient second, cheap third.',
        task: {
          prompt: `Fix everything, then get the bill under ${fmtK(SHORTENER_TARGET)} a month with 99.9% success.`,
          done: (c) => (c.chaos.failedAZs ?? []).length === 0 && c.chaos.failedRegions.length === 0 && c.result.totals.monthlyCost < SHORTENER_TARGET && avail(c) >= 0.999,
          success: 'Fast, resilient and priced for how it runs. That is a design you could defend in an interview.',
        },
      },
      { title: 'What to remember', text: ['You followed the order every good design review follows: make it work, find the bottleneck, fix it, break it on purpose, then make it cheaper. The Library has this problem (and 100 more) with targets to beat, if you want to try it without the hints.'] },
    ],
  },
  {
    id: 'build-photos', title: 'Build a photo-sharing app', concept: 'Whole system', minutes: 14, level: 'Advanced',
    summary: 'Big files, a busy feed and slow background work: the shape of most consumer apps.',
    outcomes: ['How to split heavy bytes from light requests', 'When work should move to the background', 'How the pieces fit in a real product'],
    steps: [
      {
        title: 'The brief',
        text: [
          'People scroll a feed of photos and upload new ones. Photos are big (about 300 KB each), the feed is read far more than it is written, and every upload needs thumbnails made.',
          'Today every byte goes through the API servers, and uploads wait while thumbnails are made. It is slow and very expensive.',
        ],
        idea: 'Separate the heavy bytes from the light, personal requests.',
        board: board(
          [
            U('u', 1, 'People scrolling', 'city-nyc', 400000, 2, 0.95, 300), N('lb', 'lb', 1, 1, 'Load Balancer'), N('app', 'app', 2, 1, 'Feed API', { autoscale: true, instances: 20, minInstances: 20, maxInstances: 120 }),
            N('db', 'sql', 3, 0.3, 'Posts DB', { size: 'XL' }), N('s3', 'storage', 3, 1.7, 'Photos'), N('th', 'app', 4, 1.7, 'Thumbnailer', { instances: 6, latencyMs: 400 }),
          ],
          [E('u', 'lb'), E('lb', 'app'), E('app', 'db'), E('app', 's3', { filter: 'read' }), E('app', 'th', { filter: 'write' })],
        ),
      },
      {
        title: '1. Photos from the edge',
        text: ['Add a CDN between the users and the load balancer: Users → CDN → Load Balancer, and delete Users → Load Balancer. Set what the CDN answers at the edge to 80%: photos never change once uploaded, so they cache perfectly.'],
        idea: 'Content that never changes is the easiest thing in the world to cache.',
        task: {
          prompt: 'Serve users through a CDN and get the bill under $300k a month.',
          done: (c) => ofKind(c, 'cdn').length > 0 && c.result.totals.monthlyCost < 300_000 && avail(c) >= 0.99,
          success: 'Most photo bytes now leave from edge locations near users, priced far below sending them from your servers.',
        },
      },
      {
        title: '2. Thumbnails in the background',
        text: ['Uploads wait about half a second for thumbnails. Add a Message Queue: Feed API → Queue (Writes only) → Thumbnailer, and delete Feed API → Thumbnailer.'],
        idea: 'Do the slow part after you have said "got it".',
        task: {
          prompt: 'Make thumbnails from a queue and get p99 under 250 ms.',
          done: (c) => ofKind(c, 'queue', 'stream').length > 0 && !c.edges.some((e) => e.source === c.nodes.find((n) => n.data.label === 'Feed API')?.id && e.target === c.nodes.find((n) => n.data.label === 'Thumbnailer')?.id) && p99(c) < 250 && avail(c) >= 0.99,
          success: 'The upload returns at once; the thumbnails appear a moment later.',
        },
      },
      {
        title: '3. Cache the feed',
        text: ['The posts database answers the same feed queries again and again. Add Redis: Feed API → Redis (Reads only) → Posts DB, and set Feed API → Posts DB to Writes only.'],
        task: {
          prompt: 'Get the posts database under 50% busy with 99.9% success.',
          done: (c) => ofKind(c, 'cache').length > 0 && ofKind(c, 'sql').every((n) => util(c, n) < 0.5) && avail(c) >= 0.999,
          success: 'Reads come from memory, and the database has room for growth.',
        },
      },
      {
        title: '4. Survive a zone',
        text: ['Open Break it, lose a zone, and keep 99.9% success. Whatever has only one copy needs another: the database needs Multi-AZ.'],
        task: {
          prompt: 'Keep 99.9% success with a zone down.',
          done: (c) => (c.chaos.failedAZs ?? []).length > 0 && avail(c) >= 0.999,
          success: 'You have built the core of Instagram\'s early design: CDN for photos, a cache for the feed, background work for thumbnails, and nothing that a single zone can take down.',
        },
      },
      { title: 'What to remember', text: ['Most consumer apps have this shape. Heavy bytes go through object storage and a CDN, light personal requests go through your API and a cache, and slow work goes onto queues. The Instagram case study in the Library shows how the real one grew.'] },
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
  { id: 'foundations', title: 'Foundations', color: '--cat-traffic', lessons: ['request', 'latency', 'scaling', 'vertical', 'estimates'] },
  { id: 'data', title: 'Data', color: '--cat-data', lessons: ['caching', 'replicas', 'sharding', 'search', 'consistency'] },
  { id: 'reliability', title: 'Reliability', color: '--cat-messaging', lessons: ['replication', 'region', 'slowdeps', 'retries', 'ratelimit'] },
  { id: 'async', title: 'Async and edge', color: '--cat-edge', lessons: ['queues', 'fanout', 'streams', 'cdn'] },
  { id: 'cost', title: 'Compute and cost', color: '--cat-compute', lessons: ['functions', 'daycost', 'bill'] },
  { id: 'systems', title: 'Whole systems', color: '--cat-ai', lessons: ['build-shortener', 'build-photos'] },
]

export const lessonModule = (id: string) => MODULES.find((m) => m.lessons.includes(id))
export const LESSON_ORDER = MODULES.flatMap((m) => m.lessons)
