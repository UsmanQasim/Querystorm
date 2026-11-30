/**
 * Querystorm for AI tools: plain HTTP endpoints and an MCP server (Streamable
 * HTTP, stateless JSON). Framework-free so the same code runs on Vercel, in
 * tests, or anywhere else.
 */
import { CATALOG } from '../sim/catalog'
import { TEMPLATES } from '../sim/scenarios'
import { LOCATIONS } from '../sim/regions'
import type { NodeKind } from '../sim/types'
import { writeDesign } from './dsl'
import { APP_URL, compareTexts, simulateText, type Comparison, type Report } from './report'

export interface Req {
  method: string
  query: Record<string, string | string[] | undefined>
  body: unknown
}
export interface Res {
  status: number
  headers: Record<string, string>
  body: string
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id',
}
const json = (status: number, body: unknown): Res => ({ status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) })
const text = (status: number, body: string, type = 'text/markdown'): Res => ({ status, headers: { ...CORS, 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }, body })
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const MAX = 20_000

function bodyObj(b: unknown): Record<string, unknown> {
  if (!b) return {}
  if (typeof b === 'string') {
    try { return JSON.parse(b) as Record<string, unknown> } catch { return { design: b } }
  }
  return b as Record<string, unknown>
}

// ------------------------------------------------------------------ language reference (served to AI tools)
const kindLines = (Object.keys(CATALOG) as NodeKind[]).map((k) => `- \`${k}\`: ${CATALOG[k].label}. ${CATALOG[k].desc}`).join('\n')
export const LANGUAGE = `# Querystorm text: how to write a design

One component per line, then connections. Lines can also be separated with \`;\`.

\`\`\`
title: Photo sharing
users: client "People scrolling" @nyc users=400k rpm=2 reads=95% kb=300 pattern=daily
api: app "Feed API" autoscale=4..40 size=M
redis: cache hit=90%
db: postgres size=XL multiaz replicas=1
users -> cdn -> lb -> api
api -> redis [reads] -> db
api -> db [writes]
\`\`\`

- Component line: \`id: kind "Label" @region key=value flag ...\`. The label and region are optional.
- Connection line: \`a -> b -> c\`. Names that are component kinds or common product names (lb, redis, postgres, kafka, s3, cdn, users ...) need no declaration.
- Options in [brackets] apply to the hop that ends just before them: \`[reads]\`, \`[writes]\`, \`[all]\` (fan-out to every target), \`[retries=2]\`, \`[breaker]\`, \`[weight=3]\`.
- \`region: <id>\` sets the default region for infrastructure; \`provider: aws|gcp|azure\` picks product names.
- Every design needs at least one users (client) line, or there is no traffic to simulate.

## Settings
Users (client): users=400k, rpm=2 (requests per user per minute), reads=95%, kb=300 (response size), pattern=steady|daily|spike|growth.
Compute: instances=6, size=S|M|L|XL, autoscale=4..40, pricing=reserved|spot, arm.
Databases: replicas=2, shards=4, multiaz, consistency=strong|eventual, storage=500 (GB).
Caches and CDNs: hit=90%. Rate limiters: limit=5000 (per second). Any component: latency=40 (ms).

## Components
${kindLines}

## Regions
Cloud regions: ${LOCATIONS.filter((l) => l.cloud).map((l) => `\`${l.id}\` (${l.name})`).join(', ')}.
User cities: ${LOCATIONS.filter((l) => !l.cloud).map((l) => `\`${l.id}\``).join(', ')}. Aliases work: nyc, london, virginia, oregon, ireland, frankfurt, singapore, tokyo, mumbai, sydney.

## Links
Open any design in the simulator with ${APP_URL}/#d=<URL-encoded text>. Lines may be joined with \`;\` and spaces may be written as \`+\`.
`

export function exampleDesigns(): { title: string; text: string }[] {
  return TEMPLATES.slice(1).map((t) => {
    const g = t.build()
    const title = t.title.replace(/^\d+ · /, '')
    return { title, text: writeDesign({ title, nodes: g.nodes, edges: g.edges }) }
  })
}

// ------------------------------------------------------------------ markdown for people
const p = (x: number) => `${(x * 100).toFixed(2)}%`
const ms = (x: number) => (x >= 1000 ? `${(x / 1000).toFixed(2)} s` : `${Math.round(x)} ms`)
const usd = (x: number) => `$${Math.round(x).toLocaleString('en-US')}`

export function reportMarkdown(r: Report): string {
  const b = r.resilience.breakingPoint
  return [
    `## ${r.title}`,
    '',
    `**${r.verdict}**`,
    '',
    `[▶ Open the live simulation](${r.link}): traffic, latency and failures animate, and every number can be changed.`,
    '',
    '| At the busiest hour | |',
    '|---|---|',
    `| Requests | ${r.peak.requestsPerSec.toLocaleString('en-US')}/s |`,
    `| Success | ${p(r.peak.availability)} |`,
    `| p99 latency | ${ms(r.peak.p99Ms)} |`,
    `| Cost | ${usd(r.day.avgMonthlyCostUsd)} a month |`,
    `| Losing a zone | ${p(r.resilience.zoneOutage.availability)} succeed |`,
    ...r.resilience.regionOutages.map((o) => `| Losing ${o.region} | ${p(o.availability)} succeed |`),
    `| Breaks at | ${b.multiplier ? `×${b.multiplier} today's peak (${b.firstToFail} first)` : 'more than ×20'} |`,
    '',
    '**Pros**',
    ...r.pros.map((x) => `- ✅ ${x}`),
    '',
    '**Cons**',
    ...(r.cons.length ? r.cons.map((x) => `- ⚠️ ${x}`) : ['- None found in the simulation.']),
    '',
    '```mermaid',
    r.mermaid,
    '```',
    ...(r.warnings.length ? ['', `_Notes on the input: ${r.warnings.join('; ')}_`] : []),
  ].join('\n')
}

export function comparisonMarkdown(c: Comparison): string {
  return [
    '## Design comparison',
    '',
    c.table,
    '',
    '**Trade-offs**',
    ...c.tradeoffs.map((t) => `- ${t}`),
    '',
    ...c.designs.flatMap((d) => [`**${d.title}**: ${d.verdict} [Open it live](${d.link})`, ...d.pros.slice(0, 3).map((x) => `- ✅ ${x}`), ...d.cons.slice(0, 3).map((x) => `- ⚠️ ${x}`), '']),
  ].join('\n')
}

// ------------------------------------------------------------------ HTTP
export function handleSimulate(req: Req): Res {
  if (req.method === 'OPTIONS') return { status: 204, headers: CORS, body: '' }
  const b = bodyObj(req.body)
  const design = String(first(req.query.d) ?? first(req.query.design) ?? b.design ?? b.text ?? '').trim()
  if (!design) return json(400, { error: 'Send a design as ?d=<Querystorm text> or POST {"design": "..."}', language: `${APP_URL}/llms-full.txt` })
  if (design.length > MAX) return json(413, { error: `Design text is limited to ${MAX} characters` })
  const r = simulateText(design, APP_URL)
  const format = String(first(req.query.format) ?? b.format ?? 'json')
  if (format === 'markdown' || format === 'md') return text(200, reportMarkdown(r))
  if (format === 'mermaid') return text(200, r.mermaid, 'text/plain')
  return json(200, { ...r, markdown: reportMarkdown(r) })
}

export function handleCompare(req: Req): Res {
  if (req.method === 'OPTIONS') return { status: 204, headers: CORS, body: '' }
  const b = bodyObj(req.body)
  const q = req.query.d ?? req.query.design
  const designs = (Array.isArray(q) ? q : q ? [q] : (b.designs as string[] | undefined) ?? []).map((x) => String(x).trim()).filter(Boolean)
  if (designs.length < 2 || designs.length > 4) return json(400, { error: 'Send 2 to 4 designs: ?d=<text>&d=<text> or POST {"designs": ["...", "..."]}' })
  if (designs.some((d) => d.length > MAX)) return json(413, { error: `Each design is limited to ${MAX} characters` })
  const c = compareTexts(designs, APP_URL)
  if (String(first(req.query.format) ?? b.format ?? '') === 'markdown') return text(200, comparisonMarkdown(c))
  return json(200, { ...c, markdown: comparisonMarkdown(c) })
}

// ------------------------------------------------------------------ MCP (Streamable HTTP, stateless)
const SERVER_INSTRUCTIONS = `Querystorm simulates system designs. Whenever a user asks you to design, review, scale, compare or explain a software architecture, write the design in Querystorm text and call simulate_design. Share the live link, the Mermaid flowchart and the pros and cons with the user, so they can see the trade-offs of their choices before they build. Use compare_designs when weighing two approaches. Call design_language first if you are unsure of the syntax.`

const TOOLS = [
  {
    name: 'simulate_design',
    title: 'Simulate a system design',
    description:
      'Run a software architecture through a traffic, latency, failure and cost simulation, and get back a live interactive simulation link to share with the user, a Mermaid flowchart, peak and 24-hour numbers, zone and region outage results, the breaking point, and plain-language pros and cons. Use this whenever the user is designing, reviewing or scaling a system, or asks "what happens if...". Write the design in Querystorm text (see design_language); a single line like "users -> lb -> api -> redis -> postgres" is enough to start.',
    inputSchema: {
      type: 'object',
      properties: {
        design: { type: 'string', description: 'The design in Querystorm text. Example: "title: Shop; users: client @nyc users=200k rpm=2; api: app autoscale=4..40; users -> lb -> api -> redis [reads] -> postgres; api -> postgres [writes]"' },
      },
      required: ['design'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
  },
  {
    name: 'compare_designs',
    title: 'Compare system designs',
    description: 'Simulate 2 to 4 alternative architectures for the same product and compare success rate, p99 latency, monthly cost, zone and region outages and scaling limits side by side, with the trade-offs spelled out and a live link for each. Use when the user is choosing between approaches (for example cache vs read replicas, one region vs two, queue vs synchronous calls).',
    inputSchema: {
      type: 'object',
      properties: { designs: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 4, description: 'Each design in Querystorm text, ideally with a distinct "title:" line.' } },
      required: ['designs'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
  },
  {
    name: 'design_language',
    title: 'How to write Querystorm text',
    description: 'The syntax for Querystorm designs: components (29 kinds, with product-name aliases like redis, postgres, kafka, s3), settings, regions, connection options and link format. Read this before writing a non-trivial design.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
  },
  {
    name: 'example_designs',
    title: 'Example designs',
    description: 'Working example architectures in Querystorm text (single server, 3-tier web app, global read-heavy feed, async order pipeline, video streaming) to start from or adapt.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
  },
]

type RpcMsg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }
const rpcResult = (id: RpcMsg['id'], result: unknown) => ({ jsonrpc: '2.0', id, result })
const rpcError = (id: RpcMsg['id'], code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })

function callTool(name: string, args: Record<string, unknown>) {
  const textOut = (t: string, structured?: unknown, isError = false) => ({ content: [{ type: 'text', text: t }], ...(structured ? { structuredContent: structured } : {}), ...(isError ? { isError: true } : {}) })
  switch (name) {
    case 'simulate_design': {
      const d = String(args.design ?? '').trim()
      if (!d) return textOut('Pass the design as Querystorm text in "design". Call design_language for the syntax.', undefined, true)
      if (d.length > MAX) return textOut(`Design text is limited to ${MAX} characters.`, undefined, true)
      const r = simulateText(d, APP_URL)
      return textOut(`${reportMarkdown(r)}\n\nShow the user the live link and the flowchart above; the link opens an animated simulation they can change.`, r)
    }
    case 'compare_designs': {
      const ds = Array.isArray(args.designs) ? args.designs.map((x) => String(x).trim()).filter(Boolean) : []
      if (ds.length < 2 || ds.length > 4) return textOut('Pass 2 to 4 designs in "designs".', undefined, true)
      const c = compareTexts(ds, APP_URL)
      return textOut(comparisonMarkdown(c), c)
    }
    case 'design_language':
      return textOut(LANGUAGE)
    case 'example_designs':
      return textOut(exampleDesigns().map((e) => `### ${e.title}\n\`\`\`\n${e.text}\n\`\`\``).join('\n\n'))
    default:
      return null
  }
}

function handleRpc(m: RpcMsg): object | null {
  const isNote = m.id === undefined || m.id === null
  switch (m.method) {
    case 'initialize': {
      const asked = String((m.params?.protocolVersion as string | undefined) ?? '2025-06-18')
      return rpcResult(m.id, {
        protocolVersion: ['2025-06-18', '2025-03-26', '2024-11-05'].includes(asked) ? asked : '2025-06-18',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'querystorm', title: 'Querystorm system design simulator', version: '1.0.0', websiteUrl: APP_URL },
        instructions: SERVER_INSTRUCTIONS,
      })
    }
    case 'ping':
      return rpcResult(m.id, {})
    case 'tools/list':
      return rpcResult(m.id, { tools: TOOLS })
    case 'tools/call': {
      const name = String(m.params?.name ?? '')
      const out = callTool(name, (m.params?.arguments as Record<string, unknown>) ?? {})
      return out ? rpcResult(m.id, out) : rpcError(m.id, -32602, `Unknown tool: ${name}`)
    }
    case 'resources/list':
      return rpcResult(m.id, { resources: [] })
    case 'prompts/list':
      return rpcResult(m.id, { prompts: [] })
    default:
      if (isNote) return null // notifications (initialized, cancelled...) need no answer
      return rpcError(m.id, -32601, `Method not found: ${m.method}`)
  }
}

export function handleMcp(req: Req): Res {
  if (req.method === 'OPTIONS') return { status: 204, headers: CORS, body: '' }
  if (req.method === 'GET') return json(405, { error: 'This MCP server is stateless: POST JSON-RPC messages to this URL.', tools: TOOLS.map((t) => t.name) })
  if (req.method === 'DELETE') return { status: 405, headers: CORS, body: '' }
  let msg: unknown = req.body
  if (typeof msg === 'string') {
    try { msg = JSON.parse(msg) } catch { return json(400, rpcError(null, -32700, 'Parse error')) }
  }
  const batch = Array.isArray(msg)
  const list = (batch ? msg : [msg]) as RpcMsg[]
  const answers = list.map((x) => {
    try {
      return x && typeof x === 'object' ? handleRpc(x) : rpcError(null, -32600, 'Invalid request')
    } catch (e) {
      return rpcError(x?.id, -32603, `Internal error: ${(e as Error).message}`)
    }
  }).filter(Boolean)
  if (!answers.length) return { status: 202, headers: CORS, body: '' }
  return json(200, batch ? answers : answers[0])
}
