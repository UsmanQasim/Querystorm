/**
 * Querystorm text: a small, forgiving language for system designs that people
 * and AI assistants can write by hand, and that the simulator can run.
 *
 *   title: Photo sharing
 *   users: client "People scrolling" @nyc users=400k rpm=2 reads=95% kb=300 pattern=daily
 *   api: app "Feed API" autoscale=4..40
 *   redis: cache hit=90%
 *   db: postgres size=XL multiaz
 *   users -> lb -> api
 *   api -> redis [reads] -> db
 *   api -> db [writes]
 *
 * Even one line works: `users -> lb -> api -> redis -> postgres`. Unknown names
 * that match a component alias become that component with sensible defaults.
 * Lines can also be separated with `;` so a whole design fits in a URL.
 */
import { CATALOG, defaultConfig } from '../sim/catalog'
import { DEFAULT_EDGE } from '../sim/engine'
import { autoLayout } from '../sim/grid'
import { GLOBAL, LOCATIONS } from '../sim/regions'
import type { EdgeFilter, EdgeMode, GraphEdge, GraphNode, NodeConfig, NodeKind, Pattern, Provider, SimEdgeData, SizeKey } from '../sim/types'

export interface Design {
  title: string
  provider: Provider
  nodes: (GraphNode & { type: string })[]
  edges: (GraphEdge & { type: string; data: SimEdgeData })[]
}

export interface ParseResult {
  design: Design
  /** lines that were understood but adjusted, or ignored */
  warnings: string[]
}

// ------------------------------------------------------------------ vocabulary
const KIND_ALIASES: Record<string, NodeKind> = {}
const alias = (kind: NodeKind, ...names: string[]) => {
  KIND_ALIASES[kind] = kind
  for (const n of names) KIND_ALIASES[n] = kind
}
alias('client', 'users', 'user', 'clients', 'customers', 'visitors', 'browser', 'browsers', 'mobile', 'web', 'devices', 'traffic')
alias('dns', 'geodns', 'route53', 'clouddns')
alias('cdn', 'cloudfront', 'akamai', 'fastly', 'cloudflare', 'edge-cache')
alias('edgefn', 'edge', 'edge-functions', 'workers-edge', 'lambda-edge')
alias('waf', 'firewall', 'shield')
alias('ratelimiter', 'rate-limiter', 'ratelimit', 'rate-limit', 'limiter', 'throttle')
alias('lb', 'alb', 'nlb', 'elb', 'load-balancer', 'loadbalancer', 'balancer', 'nginx', 'haproxy')
alias('gateway', 'api-gateway', 'apigateway', 'apigw', 'kong')
alias('websocket', 'websockets', 'ws', 'socket', 'sockets', 'realtime')
alias('app', 'api', 'apis', 'server', 'servers', 'service', 'services', 'backend', 'web-server', 'ec2', 'vm', 'vms', 'monolith')
alias('container', 'containers', 'fargate', 'cloud-run', 'cloudrun', 'ecs')
alias('k8s', 'kubernetes', 'eks', 'gke', 'aks', 'pods')
alias('serverless', 'lambda', 'functions', 'function', 'faas', 'cloud-functions')
alias('worker', 'workers', 'consumer', 'consumers', 'jobs', 'job-runner')
alias('sql', 'postgres', 'postgresql', 'mysql', 'mariadb', 'rds', 'aurora', 'database', 'db', 'relational')
alias('nosql', 'dynamodb', 'dynamo', 'mongodb', 'mongo', 'cassandra', 'scylla', 'firestore', 'bigtable', 'kv', 'key-value')
alias('cache', 'redis', 'memcached', 'elasticache', 'valkey')
alias('storage', 's3', 'bucket', 'blob', 'gcs', 'object-storage', 'files')
alias('search', 'elasticsearch', 'opensearch', 'solr', 'search-index')
alias('queue', 'sqs', 'rabbitmq', 'message-queue', 'mq')
alias('stream', 'kafka', 'kinesis', 'event-stream', 'events', 'pulsar')
alias('pubsub', 'sns', 'topic', 'eventbridge', 'pub-sub', 'fanout')
alias('notify', 'notifications', 'email', 'sms', 'push', 'ses')
alias('globaldb', 'spanner', 'cosmosdb', 'cosmos', 'global-db', 'cockroachdb', 'global-database')
alias('warehouse', 'bigquery', 'snowflake', 'redshift', 'analytics-db', 'olap')
alias('streamproc', 'flink', 'stream-processor', 'spark-streaming', 'kafka-streams')
alias('inference', 'ml', 'model', 'gpu', 'llm', 'model-serving')
alias('external', 'third-party', 'thirdparty', 'stripe', 'openai', 'payments', 'partner-api')
alias('auth', 'cognito', 'auth0', 'identity', 'login', 'sso')

/** Labels for names that read better than the catalog's generic ones. */
const NICE: Record<string, string> = {
  api: 'API', db: 'Database', lb: 'Load Balancer', alb: 'Load Balancer', cdn: 'CDN', dns: 'DNS', geodns: 'GeoDNS', waf: 'WAF',
  postgres: 'Postgres', postgresql: 'Postgres', mysql: 'MySQL', redis: 'Redis', memcached: 'Memcached', dynamodb: 'DynamoDB', mongodb: 'MongoDB', mongo: 'MongoDB',
  cassandra: 'Cassandra', kafka: 'Kafka', kinesis: 'Kinesis', sqs: 'SQS', rabbitmq: 'RabbitMQ', sns: 'SNS', s3: 'S3', lambda: 'Lambda', elasticsearch: 'Elasticsearch',
  opensearch: 'OpenSearch', spanner: 'Spanner', bigquery: 'BigQuery', snowflake: 'Snowflake', redshift: 'Redshift', flink: 'Flink', stripe: 'Stripe', openai: 'OpenAI',
  cloudfront: 'CloudFront', cloudflare: 'Cloudflare', users: 'Users', workers: 'Workers', email: 'Email', sms: 'SMS',
}

const REGION_ALIASES: Record<string, string> = {
  nyc: 'city-nyc', 'new-york': 'city-nyc', newyork: 'city-nyc', ny: 'city-nyc', us: 'city-nyc', usa: 'city-nyc',
  sf: 'city-sf', 'san-francisco': 'city-sf', bay: 'city-sf', london: 'city-london', uk: 'city-london', karachi: 'city-karachi', lahore: 'city-lahore', pakistan: 'city-karachi',
  lagos: 'city-lagos', nigeria: 'city-lagos', jakarta: 'city-jakarta', indonesia: 'city-jakarta', seoul: 'city-seoul', korea: 'city-seoul', mexico: 'city-mexico', 'mexico-city': 'city-mexico',
  virginia: 'us-east-1', 'us-east': 'us-east-1', oregon: 'us-west-2', 'us-west': 'us-west-2', montreal: 'ca-central-1', canada: 'ca-central-1',
  'sao-paulo': 'sa-east-1', saopaulo: 'sa-east-1', brazil: 'sa-east-1', ireland: 'eu-west-1', 'eu-west': 'eu-west-1', europe: 'eu-west-1', eu: 'eu-west-1',
  frankfurt: 'eu-central-1', germany: 'eu-central-1', 'eu-central': 'eu-central-1', uae: 'me-central-1', dubai: 'me-central-1', 'middle-east': 'me-central-1',
  mumbai: 'ap-south-1', india: 'ap-south-1', singapore: 'ap-southeast-1', asia: 'ap-southeast-1', tokyo: 'ap-northeast-1', japan: 'ap-northeast-1',
  sydney: 'ap-southeast-2', australia: 'ap-southeast-2', 'cape-town': 'af-south-1', capetown: 'af-south-1', africa: 'af-south-1', global: GLOBAL,
}

export const resolveKind = (word: string): NodeKind | undefined => KIND_ALIASES[word.toLowerCase().replace(/_/g, '-')]
export function resolveRegion(word: string): string | undefined {
  const w = word.toLowerCase().replace(/_/g, '-').replace(/\s+/g, '-')
  if (LOCATIONS.some((l) => l.id === w) || w === GLOBAL) return w
  if (REGION_ALIASES[w]) return REGION_ALIASES[w]
  const byName = LOCATIONS.find((l) => l.name.toLowerCase().startsWith(w.replace(/-/g, ' ')))
  return byName?.id
}

const titleCase = (id: string) =>
  NICE[id.toLowerCase()] ??
  id.split(/[-_\s]+/).filter(Boolean).map((w) => (NICE[w.toLowerCase()] && w.length <= 4 ? NICE[w.toLowerCase()] : w[0].toUpperCase() + w.slice(1))).join(' ')

// ------------------------------------------------------------------ values
function num(v: string): number {
  const m = v.trim().toLowerCase().replace(/[,_]/g, '').match(/^(-?\d*\.?\d+)\s*(k|m|b|%)?$/)
  if (!m) return NaN
  const x = Number(m[1])
  return m[2] === 'k' ? x * 1e3 : m[2] === 'm' ? x * 1e6 : m[2] === 'b' ? x * 1e9 : m[2] === '%' ? x / 100 : x
}
const ratio = (v: string) => {
  const x = num(v)
  const r = v.includes('%') ? x : x > 1 ? x / 100 : x
  return Math.round(r * 1e6) / 1e6
}
const SIZES: SizeKey[] = ['S', 'M', 'L', 'XL']

/** Apply one `key=value` (or bare flag) to a node's config. Returns a warning if not understood. */
function applyField(kind: NodeKind, cfg: Partial<NodeConfig>, key: string, value: string | null): string | null {
  const k = key.toLowerCase().replace(/[-_]/g, '')
  const v = value ?? ''
  const n = () => num(v)
  switch (k) {
    case 'users': cfg.users = n(); break
    case 'rpm': case 'reqperusermin': case 'requestsperminute': cfg.reqPerUserMin = n(); break
    case 'rps': case 'qps': if (kind === 'client') { cfg.users = n(); cfg.reqPerUserMin = 60 } else return `"${key}" only applies to users`; break
    case 'reads': case 'readratio': case 'read': cfg.readRatio = ratio(v); break
    case 'writes': case 'write': cfg.readRatio = 1 - ratio(v); break
    case 'kb': case 'payload': case 'payloadkb': cfg.payloadKB = n(); break
    case 'pattern': if (['steady', 'daily', 'spike', 'growth'].includes(v)) cfg.pattern = v as Pattern; else return `pattern must be steady, daily, spike or growth`; break
    case 'instances': case 'nodes': case 'count': case 'replicas_app': cfg.instances = n(); break
    case 'size': { const s = v.toUpperCase() as SizeKey; if (SIZES.includes(s)) cfg.size = s; else return 'size must be S, M, L or XL'; break }
    case 'autoscale': case 'auto': {
      if (value === null || v === 'true' || v === 'on') { cfg.autoscale = true; break }
      if (v === 'false' || v === 'off') { cfg.autoscale = false; break }
      const m = v.match(/^(\d+[km]?)\s*(?:\.\.|-|to|:)\s*(\d+[km]?)$/i)
      if (!m) return 'autoscale looks like autoscale=2..20'
      cfg.autoscale = true
      cfg.minInstances = num(m[1])
      cfg.maxInstances = num(m[2])
      cfg.instances = num(m[1])
      break
    }
    case 'min': case 'mininstances': cfg.minInstances = n(); break
    case 'max': case 'maxinstances': cfg.maxInstances = n(); break
    case 'replicas': cfg.replicas = n(); break
    case 'shards': case 'partitions': cfg.shards = n(); break
    case 'multiaz': case 'ha': case 'standby': cfg.multiAz = value === null || !['false', 'off', 'no'].includes(v); break
    case 'hit': case 'hitrate': case 'cachehit': cfg.hitRate = ratio(v); break
    case 'limit': case 'ratelimit': case 'concurrency': cfg.rateLimit = n(); break
    case 'latency': case 'latencyms': case 'ms': cfg.latencyMs = n(); break
    case 'storage': case 'storagegb': case 'gb': cfg.storageGB = n(); break
    case 'tb': cfg.storageGB = n() * 1000; break
    case 'pricing': if (['ondemand', 'on-demand', 'reserved', 'spot'].includes(v)) cfg.pricing = (v === 'on-demand' ? 'ondemand' : v) as NodeConfig['pricing']; else return 'pricing must be ondemand, reserved or spot'; break
    case 'reserved': cfg.pricing = 'reserved'; break
    case 'spot': cfg.pricing = 'spot'; break
    case 'arm': case 'graviton': cfg.arch = 'arm'; break
    case 'arch': cfg.arch = v === 'arm' ? 'arm' : 'x86'; break
    case 'consistency': if (v === 'strong' || v === 'eventual') cfg.consistency = v; else return 'consistency must be strong or eventual'; break
    case 'strong': cfg.consistency = 'strong'; break
    case 'eventual': cfg.consistency = 'eventual'; break
    case 'cost': case 'unitcost': cfg.unitCost = n(); break
    case 'region': { const r = resolveRegion(v); if (r) cfg.region = r; else return `unknown region "${v}"`; break }
    default: return `unknown setting "${key}"`
  }
  for (const [f, val] of Object.entries(cfg)) if (typeof val === 'number' && Number.isNaN(val)) { delete (cfg as Record<string, unknown>)[f]; return `"${key}=${v}" is not a number` }
  return null
}

// ------------------------------------------------------------------ parse
const NODE_LINE = /^([A-Za-z][\w-]*)\s*:\s*([A-Za-z][\w-]*)\b(.*)$/
const RESERVED = new Set(['title', 'name', 'provider', 'cloud', 'region'])

function tokens(rest: string): string[] {
  return rest.match(/"[^"]*"|'[^']*'|\S+/g) ?? []
}

export function parseDesign(text: string): ParseResult {
  const warnings: string[] = []
  const lines = text.replace(/\r/g, '').split(/\n|;/).map((l) => l.replace(/(^|\s)(#|\/\/).*$/, '').trim()).filter(Boolean)
  let title = 'Untitled design'
  let provider: Provider = 'aws'
  let defaultRegion: string | null = null
  type Decl = { id: string; kind: NodeKind; label: string; cfg: Partial<NodeConfig>; explicitRegion: boolean }
  const decls = new Map<string, Decl>()
  const order: string[] = []
  const edgeLines: { hops: string[]; opts: string[]; line: string }[] = []

  const declare = (id: string, kind: NodeKind, label?: string): Decl => {
    let d = decls.get(id)
    if (!d) {
      d = { id, kind, label: label ?? titleCase(id) ?? CATALOG[kind].label, cfg: {}, explicitRegion: false }
      decls.set(id, d)
      order.push(id)
    }
    return d
  }

  for (const line of lines) {
    if (line.includes('->')) {
      // a -> b [reads] -> c : options apply to the hop that ends at the name before them
      const parts = line.split('->').map((p) => p.trim())
      if (parts.length < 2 || parts.some((p) => !p.replace(/\[[^\]]*\]/g, '').trim())) { warnings.push(`Ignored "${line}": a connection needs a name on both sides of each ->`); continue }
      const names = parts.map((p) => p.replace(/\[[^\]]*\]/g, '').trim())
      const opts = parts.map((p) => (p.match(/\[([^\]]*)\]/)?.[1] ?? '').split(/[,\s]+/).filter(Boolean))
      for (let i = 0; i < names.length - 1; i++) edgeLines.push({ hops: [names[i], names[i + 1]], opts: opts[i + 1], line })
      continue
    }
    const kv = line.match(/^(\w+)\s*:\s*(.+)$/)
    if (kv && RESERVED.has(kv[1].toLowerCase()) && !(kv[1].toLowerCase() === 'region' && resolveKind(kv[2].split(/\s/)[0]))) {
      const key = kv[1].toLowerCase()
      const val = kv[2].trim().replace(/^["']|["']$/g, '')
      if (key === 'title' || key === 'name') title = val
      else if (key === 'provider' || key === 'cloud') {
        const p = val.toLowerCase()
        if (p === 'aws' || p === 'gcp' || p === 'azure') provider = p
        else if (p === 'google' || p === 'google-cloud') provider = 'gcp'
        else warnings.push(`Unknown provider "${val}", using AWS`)
      } else if (key === 'region') {
        const r = resolveRegion(val)
        if (r) defaultRegion = r
        else warnings.push(`Unknown region "${val}"`)
      }
      continue
    }
    const m = line.match(NODE_LINE)
    if (!m) { warnings.push(`Ignored "${line}"`); continue }
    const [, id, kindWord, rest] = m
    const kind = resolveKind(kindWord)
    if (!kind) { warnings.push(`Unknown component "${kindWord}" in "${line}"`); continue }
    let label: string | undefined
    const d = declare(id, kind)
    d.kind = kind
    if (resolveKind(id) && NICE[kindWord.toLowerCase()]) d.label = NICE[kindWord.toLowerCase()]
    for (const t of tokens(rest)) {
      if (/^["'].*["']$/.test(t)) { label = t.slice(1, -1); continue }
      if (t.startsWith('@')) {
        const r = resolveRegion(t.slice(1))
        if (r) { d.cfg.region = r; d.explicitRegion = true } else warnings.push(`Unknown region "${t.slice(1)}" for ${id}`)
        continue
      }
      const eq = t.indexOf('=')
      const w = eq >= 0 ? applyField(kind, d.cfg, t.slice(0, eq), t.slice(eq + 1)) : applyField(kind, d.cfg, t, null)
      if (w) warnings.push(`${id}: ${w}`)
      if (eq >= 0 && t.slice(0, eq).toLowerCase() === 'region') d.explicitRegion = true
    }
    if (label) d.label = label
  }

  // edges may introduce components by name
  for (const e of edgeLines) {
    for (const h of e.hops) {
      if (decls.has(h)) continue
      const kind = resolveKind(h)
      if (kind) declare(h, kind)
      else warnings.push(`"${h}" is not declared and is not a component name; declare it like "${h}: app"`)
    }
  }

  // regions: infrastructure follows the default, else the region users are closest to among cloud regions
  const firstUsers = order.map((id) => decls.get(id)!).find((d) => d.kind === 'client')
  const inferred = defaultRegion ?? nearestCloud(firstUsers?.cfg.region ?? 'city-nyc')
  const nodes: Design['nodes'] = order.map((id) => {
    const d = decls.get(id)!
    const cfg: Partial<NodeConfig> = { ...d.cfg }
    if (d.kind === 'client') {
      cfg.users ??= 100_000
      cfg.reqPerUserMin ??= 1
      cfg.region ??= 'city-nyc'
      cfg.pattern ??= 'daily'
    } else if (!d.explicitRegion && !CATALOG[d.kind].global) cfg.region = inferred
    // a sketch with no sizing gets a fleet that follows the traffic
    if (CATALOG[d.kind].autoscalable && cfg.autoscale === undefined && cfg.instances === undefined) {
      cfg.autoscale = true
      cfg.minInstances ??= 2
      cfg.maxInstances ??= 20
    }
    if (cfg.autoscale && cfg.instances === undefined && cfg.minInstances !== undefined) cfg.instances = cfg.minInstances
    return { id: `n-${id}`, type: 'sim', position: { x: 0, y: 0 }, data: { kind: d.kind, label: d.label, config: defaultConfig(d.kind, cfg), locked: false } }
  })
  const ids = new Set(nodes.map((n) => n.id))
  const edges: Design['edges'] = []
  const seen = new Set<string>()
  for (const e of edgeLines) {
    const data: SimEdgeData = { ...DEFAULT_EDGE }
    for (const o of e.opts.map((x) => x.toLowerCase())) {
      if (o === 'reads' || o === 'read' || o === 'r') data.filter = 'read' as EdgeFilter
      else if (o === 'writes' || o === 'write' || o === 'w') data.filter = 'write' as EdgeFilter
      else if (o === 'all' || o === 'every' || o === 'fanout' || o === 'broadcast' || o === 'each') data.mode = 'all' as EdgeMode
      else if (o === 'breaker' || o === 'circuit-breaker') data.breaker = true
      else if (o.startsWith('retries=') || o.startsWith('retry=')) data.retries = Math.max(0, Math.min(5, num(o.split('=')[1]) || 0))
      else if (o.startsWith('weight=')) data.weight = Math.max(0, num(o.split('=')[1]) || 1)
      else warnings.push(`Unknown connection option "${o}"`)
    }
    for (let i = 0; i < e.hops.length - 1; i++) {
      const a = `n-${e.hops[i]}`
      const b = `n-${e.hops[i + 1]}`
      if (!ids.has(a) || !ids.has(b)) continue
      const key = `${a}>${b}>${data.filter}`
      if (seen.has(key)) continue
      seen.add(key)
      const tgt = nodes.find((n) => n.id === b)!
      if (tgt.data.kind === 'client') { warnings.push(`Nothing can send requests to users (${e.hops[i + 1]})`); continue }
      edges.push({ id: `e-${e.hops[i]}-${e.hops[i + 1]}-${data.filter}`, type: 'sim', source: a, target: b, data: { ...data } })
    }
  }
  if (!nodes.some((n) => n.data.kind === 'client')) warnings.push('No users: add a line like "users: client @nyc users=100k" so there is traffic to simulate')
  const laid = autoLayout({ nodes, edges })
  return { design: { title, provider, nodes: laid.nodes as Design['nodes'], edges }, warnings }
}

function nearestCloud(loc: string): string {
  const l = LOCATIONS.find((x) => x.id === loc)
  if (!l) return 'us-east-1'
  if (l.cloud) return l.id
  let best = 'us-east-1'
  let bestD = Infinity
  for (const c of LOCATIONS.filter((x) => x.cloud)) {
    const d = (c.lat - l.lat) ** 2 + (c.lon - l.lon) ** 2
    if (d < bestD) { bestD = d; best = c.id }
  }
  return best
}

// ------------------------------------------------------------------ write
const FIELD_KEYS: [keyof NodeConfig, string][] = [
  ['users', 'users'], ['reqPerUserMin', 'rpm'], ['readRatio', 'reads'], ['payloadKB', 'kb'], ['pattern', 'pattern'],
  ['size', 'size'], ['instances', 'instances'], ['replicas', 'replicas'], ['shards', 'shards'], ['hitRate', 'hit'], ['rateLimit', 'limit'],
  ['latencyMs', 'latency'], ['storageGB', 'storage'], ['pricing', 'pricing'], ['consistency', 'consistency'], ['unitCost', 'cost'],
]
const fmtN = (x: number) => (x >= 1e6 && x % 1e5 === 0 ? `${x / 1e6}m` : x >= 1e3 && x % 100 === 0 ? `${x / 1e3}k` : String(Math.round(x * 1000) / 1000))
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'part'

/** Write a board as Querystorm text, keeping only settings that differ from the defaults. */
export function writeDesign(g: { title?: string; nodes: GraphNode[]; edges: GraphEdge[] }): string {
  const ids = new Map<string, string>()
  const used = new Set<string>()
  for (const n of g.nodes) {
    let s = slug(n.data.label)
    if (used.has(s)) { let i = 2; while (used.has(`${s}-${i}`)) i++; s = `${s}-${i}` }
    used.add(s)
    ids.set(n.id, s)
  }
  const out: string[] = []
  if (g.title && g.title !== 'Untitled design') out.push(`title: ${g.title}`)
  const regions = g.nodes.filter((n) => n.data.kind !== 'client' && !CATALOG[n.data.kind].global).map((n) => n.data.config.region)
  const main = regions.sort((a, b) => regions.filter((r) => r === b).length - regions.filter((r) => r === a).length)[0]
  if (main) out.push(`region: ${main}`)
  for (const n of g.nodes) {
    const c = n.data.config
    const d = defaultConfig(n.data.kind, {})
    const parts: string[] = [`${ids.get(n.id)}: ${n.data.kind}`, `"${n.data.label}"`]
    // users always spell out their traffic, so the text reads on its own
    const always = n.data.kind === 'client' ? new Set<keyof NodeConfig>(['users', 'reqPerUserMin', 'readRatio', 'pattern']) : CATALOG[n.data.kind].autoscalable && !c.autoscale ? new Set<keyof NodeConfig>(['instances']) : new Set<keyof NodeConfig>()
    if (n.data.kind === 'client' || (c.region !== main && !CATALOG[n.data.kind].global)) parts.push(`@${c.region}`)
    for (const [k, key] of FIELD_KEYS) {
      if ((c[k] === d[k] && !always.has(k)) || c[k] === undefined) continue
      if (k === 'instances' && c.autoscale) continue
      const v = c[k]
      parts.push(`${key}=${k === 'readRatio' || k === 'hitRate' ? `${Math.round(Number(v) * 10000) / 100}%` : typeof v === 'number' ? fmtN(v) : String(v)}`)
    }
    if (c.autoscale && CATALOG[n.data.kind].autoscalable) parts.push(`autoscale=${c.minInstances}..${c.maxInstances}`)
    if (c.multiAz) parts.push('multiaz')
    if (c.arch === 'arm') parts.push('arm')
    out.push(parts.join(' '))
  }
  for (const e of g.edges) {
    const o: string[] = []
    if (e.data?.filter === 'read') o.push('reads')
    if (e.data?.filter === 'write') o.push('writes')
    if (e.data?.mode === 'all') o.push('all')
    if (e.data?.retries) o.push(`retries=${e.data.retries}`)
    if (e.data?.breaker) o.push('breaker')
    if (e.data && e.data.weight !== 1 && e.data.mode !== 'all') o.push(`weight=${e.data.weight}`)
    out.push(`${ids.get(e.source)} -> ${ids.get(e.target)}${o.length ? ` [${o.join(', ')}]` : ''}`)
  }
  return out.join('\n')
}

// ------------------------------------------------------------------ links
/** Compact form of the text for a URL: lines joined with `;`. */
export const compactText = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean).join('; ')
export const designLink = (base: string, text: string) => `${base.replace(/\/$/, '')}/#d=${encodeURIComponent(compactText(text))}`
/** Read a `#d=` value: tolerant of `+` for spaces and of text that was never encoded. */
export function decodeLinkText(raw: string): string {
  let s = raw.replace(/\+/g, ' ')
  try { s = decodeURIComponent(s) } catch { /* already plain */ }
  return s
}

// ------------------------------------------------------------------ flowchart
const shape = (kind: NodeKind, label: string) => {
  const l = label.replace(/"/g, "'")
  if (kind === 'client') return `(["${l}"])`
  if (['sql', 'nosql', 'globaldb', 'storage', 'warehouse', 'search', 'cache'].includes(kind)) return `[("${l}")]`
  if (['queue', 'stream', 'pubsub'].includes(kind)) return `[/"${l}"/]`
  if (['cdn', 'dns', 'lb', 'gateway', 'waf', 'ratelimiter', 'edgefn'].includes(kind)) return `{{"${l}"}}`
  return `["${l}"]`
}

/** A Mermaid flowchart of the design, with live numbers when a result is given. */
export function toMermaid(g: { nodes: GraphNode[]; edges: GraphEdge[] }, res?: { nodes: Record<string, { util: number; healthy: boolean }>; edges: Record<string, { rps: number }> }): string {
  const id = (s: string) => s.replace(/[^A-Za-z0-9_]/g, '_')
  const lines = ['flowchart LR']
  for (const n of g.nodes) {
    const m = res?.nodes[n.id]
    const busy = m && n.data.kind !== 'client' && m.util > 0.01 && !['lb', 'dns', 'cdn', 'queue', 'pubsub', 'gateway', 'waf'].includes(n.data.kind) ? ` · ${Math.round(m.util * 100)}% busy` : ''
    lines.push(`  ${id(n.id)}${shape(n.data.kind, `${n.data.label}${busy}`)}`)
  }
  for (const e of g.edges) {
    const r = res?.edges[e.id]?.rps
    const parts: string[] = []
    if (r && r > 0) parts.push(r >= 1000 ? `${(r / 1000).toFixed(r >= 10000 ? 0 : 1)}k/s` : `${Math.round(r)}/s`)
    if (e.data?.filter === 'read') parts.push('reads')
    if (e.data?.filter === 'write') parts.push('writes')
    const arrow = e.data?.mode === 'all' ? '-.->' : '-->'
    lines.push(`  ${id(e.source)} ${arrow}${parts.length ? `|"${parts.join(' ')}"|` : ''} ${id(e.target)}`)
  }
  if (res) {
    const hot = g.nodes.filter((n) => (res.nodes[n.id]?.util ?? 0) > 0.85 || res.nodes[n.id]?.healthy === false).map((n) => id(n.id))
    if (hot.length) lines.push('  classDef hot fill:#f8d7d3,stroke:#c0392b,stroke-width:2px', `  class ${hot.join(',')} hot`)
  }
  return lines.join('\n')
}
