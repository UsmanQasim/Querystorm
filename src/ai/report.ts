/**
 * Run a design through the simulator and describe it the way an engineer would
 * in a design review: the numbers at peak and over a day, what happens when a
 * zone or region is lost, how far it scales, what it costs, and the pros and
 * cons that follow. Shared by the HTTP API and the MCP server.
 */
import { advise } from '../sim/advisor'
import { findLimit, steadyState } from '../sim/analysis'
import { CATALOG } from '../sim/catalog'
import { runDay } from '../sim/engine'
import { GLOBAL, getLocation } from '../sim/regions'
import { emptyChaos } from '../sim/types'
import { designLink, parseDesign, toMermaid, writeDesign, type Design } from './dsl'

import { SITE_URL } from '../site'
export const APP_URL = SITE_URL

export interface Report {
  title: string
  /** open this to see the design running, animated, in the simulator */
  link: string
  /** the design as Querystorm text (canonical form) */
  text: string
  /** a Mermaid flowchart with live numbers; render it inline where Mermaid is supported */
  mermaid: string
  peak: { requestsPerSec: number; availability: number; p99Ms: number; avgLatencyMs: number; monthlyCostUsd: number; costPerMillionUsd: number; bottleneck: { name: string; busy: number } | null }
  day: { availability: number; p99Ms: number; avgMonthlyCostUsd: number; worstHour: number }
  resilience: {
    zoneOutage: { availability: number }
    regionOutages: { region: string; availability: number }[]
    breakingPoint: { multiplier: number | null; maxRequestsPerSec: number; firstToFail: string | null }
  }
  components: { name: string; kind: string; service: string; region: string; requestsPerSec: number; busy: number | null; latencyMs: number; monthlyCostUsd: number }[]
  pros: string[]
  cons: string[]
  advice: { severity: string; title: string; detail: string }[]
  verdict: string
  warnings: string[]
}

const pct = (x: number, d = 2) => `${(x * 100).toFixed(d)}%`
const ms = (x: number) => (x >= 1000 ? `${(x / 1000).toFixed(2)} s` : `${Math.round(x)} ms`)
// under $100 keeps cents, so a per-million price of $0.42 is not shown as $0
const usd = (x: number) => (x >= 1e6 ? `$${(x / 1e6).toFixed(2)}M` : x >= 1e4 ? `$${Math.round(x / 1000)}k` : x >= 100 ? `$${Math.round(x).toLocaleString('en-US')}` : `$${x.toFixed(2)}`)
const rps = (x: number) => (x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `${(x / 1e3).toFixed(1)}k` : `${Math.round(x)}`)
const r = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d
const NO_BUSY = new Set(['lb', 'gateway', 'waf', 'queue', 'pubsub', 'dns', 'cdn', 'edgefn', 'auth', 'client'])

export function analyze(design: Design, opts: { base?: string; warnings?: string[]; quick?: boolean } = {}): Report {
  const { nodes, edges } = design
  const chaos = emptyChaos()
  const name = (id: string | null | undefined) => (id ? nodes.find((n) => n.id === id)?.data.label ?? id : null)
  const peak = steadyState(nodes, edges, chaos, 1, 16)
  const day = runDay(nodes, edges, chaos, opts.quick ? 600 : 300)
  const t = peak.totals

  // resilience: lose one zone in every region at once, then each whole region on its own
  const regions = [...new Set(nodes.filter((n) => n.data.kind !== 'client' && n.data.config.region !== GLOBAL).map((n) => n.data.config.region))]
  const zone = steadyState(nodes, edges, { ...chaos, failedAZs: regions }, 1, 16).totals.availability
  const regionOutages = regions.map((rg) => ({ region: getLocation(rg)?.name ?? rg, availability: r(steadyState(nodes, edges, { ...chaos, failedRegions: [rg] }, 1, 16).totals.availability, 4) }))
  const limit = opts.quick ? null : findLimit(nodes, edges, chaos)

  const components = nodes
    .filter((n) => n.data.kind !== 'client')
    .map((n) => {
      const m = peak.nodes[n.id]
      return {
        name: n.data.label, kind: n.data.kind, service: CATALOG[n.data.kind].providers[design.provider], region: getLocation(n.data.config.region)?.name ?? n.data.config.region,
        requestsPerSec: Math.round(m.inRead + m.inWrite), busy: NO_BUSY.has(n.data.kind) ? null : r(m.util, 3), latencyMs: r(m.latency), monthlyCostUsd: Math.round(m.cost + m.egressCost),
      }
    })
  const advice = advise(nodes, edges, peak).map((a) => ({ severity: a.severity, title: a.title, detail: a.detail }))

  // ------------------------------------------------------------ pros and cons, from the numbers
  const pros: string[] = []
  const cons: string[] = []
  if (t.offered <= 0) cons.push('No traffic reaches the system: add users and connect them to the first component.')
  if (t.availability >= 0.999) pros.push(`Handles the busiest hour: ${pct(t.availability)} of ${rps(t.offered)} requests/s succeed.`)
  else if (t.offered > 0) cons.push(`Fails at the busiest hour: only ${pct(t.availability)} of ${rps(t.offered)} requests/s succeed${t.bottleneckId ? `; ${name(t.bottleneckId)} is ${Math.round(t.bottleneckUtil * 100)}% busy` : ''}.`)
  if (t.offered > 0 && t.availability > 0) {
    if (t.p99 <= 200) pros.push(`Fast: p99 latency ${ms(t.p99)} at peak.`)
    else if (t.p99 > 500) cons.push(`Slow tail: p99 latency ${ms(t.p99)} at peak.`)
  }
  if (t.bottleneckId && t.bottleneckUtil > 0.8 && t.availability >= 0.999) cons.push(`Little headroom: ${name(t.bottleneckId)} is ${Math.round(t.bottleneckUtil * 100)}% busy at peak.`)
  if (zone >= 0.999 && regions.length) pros.push('Survives losing an availability zone with no visible impact.')
  else if (regions.length && t.offered > 0) cons.push(`Losing one availability zone drops success to ${pct(zone)}.`)
  const worstRegion = regionOutages.reduce<{ region: string; availability: number } | null>((w, x) => (!w || x.availability < w.availability ? x : w), null)
  if (regions.length > 1 && worstRegion && worstRegion.availability >= 0.99) pros.push(`Survives losing a whole region (worst case ${pct(worstRegion.availability)}).`)
  else if (worstRegion && t.offered > 0) cons.push(`A ${worstRegion.region} region outage takes success down to ${pct(worstRegion.availability)}${regions.length === 1 ? ' (everything runs in one region)' : ''}.`)
  if (limit && limit.breakAt === null) pros.push('Scales past 20× today\'s peak in the stress test.')
  else if (limit && limit.breakAt !== null && limit.breakAt >= 3) pros.push(`Room to grow: holds up to about ${rps(limit.safeRps)} requests/s (${limit.breakAt > 1 ? `breaks near ×${limit.breakAt}` : ''}), ${name(limit.breakerId)} gives out first.`)
  else if (limit && limit.breakAt !== null && t.availability >= 0.999) cons.push(`Not much room to grow: breaks near ×${limit.breakAt} of today's peak, at ${name(limit.breakerId)}.`)
  if (t.offered > 0 && t.availability > 0) {
    const egressShare = t.monthlyCost > 0 ? t.egressCost / t.monthlyCost : 0
    if (egressShare > 0.5) cons.push(`Data transfer is ${Math.round(egressShare * 100)}% of the bill; a CDN or smaller responses would cut it.`)
    pros.push(`Costs about ${usd(day.avgMonthlyCost)} a month (${usd(t.costPerMillion)} per million requests at peak).`)
  }
  const kinds = new Set(nodes.map((n) => n.data.kind))
  if (kinds.has('cache') || kinds.has('cdn')) pros.push('Caching keeps repeated reads off the database.')
  if ([...kinds].some((k) => CATALOG[k].async)) pros.push('Slow or bursty work is decoupled through a queue or stream.')
  if (nodes.some((n) => CATALOG[n.data.kind].autoscalable && n.data.config.autoscale)) pros.push('Autoscaling follows traffic instead of paying for the peak all day.')
  if (day.maxBacklogSec > 300) cons.push(`Queues fall up to ${Math.round(day.maxBacklogSec / 60)} minutes behind during the day.`)
  for (const a of advice.filter((x) => x.severity === 'critical')) if (cons.length < 8) cons.push(`${a.title}: ${a.detail}`)

  const verdict =
    t.offered <= 0 ? 'Nothing to simulate yet.'
      : t.availability < 0.99 ? `Not ready: it fails under its own peak load${t.bottleneckId ? ` (${name(t.bottleneckId)} is the bottleneck)` : ''}.`
        : zone < 0.99 ? 'Works on a good day, but a single zone failure would cause an outage.'
          : regions.length === 1 ? 'Solid within one region; a regional outage would take it down.'
            : 'Production-shaped: meets its peak, survives zone and region failures.'

  const text = writeDesign({ title: design.title, nodes, edges })
  return {
    title: design.title,
    link: designLink(opts.base ?? APP_URL, text),
    text,
    mermaid: toMermaid({ nodes, edges }, peak),
    peak: {
      requestsPerSec: Math.round(t.offered), availability: r(t.availability, 5), p99Ms: r(t.p99), avgLatencyMs: r(t.avgLatency), monthlyCostUsd: Math.round(t.monthlyCost), costPerMillionUsd: r(t.costPerMillion, 2),
      bottleneck: t.bottleneckId ? { name: name(t.bottleneckId)!, busy: r(t.bottleneckUtil, 3) } : null,
    },
    day: { availability: r(day.dayAvailability, 5), p99Ms: r(day.dayP99), avgMonthlyCostUsd: Math.round(day.avgMonthlyCost), worstHour: day.worstHour },
    resilience: {
      zoneOutage: { availability: r(zone, 5) },
      regionOutages,
      breakingPoint: { multiplier: limit?.breakAt ?? null, maxRequestsPerSec: Math.round(limit?.safeRps ?? 0), firstToFail: name(limit?.breakerId) },
    },
    components,
    pros,
    cons,
    advice,
    verdict,
    warnings: opts.warnings ?? [],
  }
}

/** Parse text (or accept a parsed design) and analyse it. */
export function simulateText(text: string, base?: string): Report {
  const { design, warnings } = parseDesign(text)
  return analyze(design, { base, warnings })
}

export interface Comparison {
  designs: Pick<Report, 'title' | 'link' | 'peak' | 'day' | 'resilience' | 'pros' | 'cons' | 'verdict'>[]
  table: string
  tradeoffs: string[]
}

/** Compare two or more designs on the same terms, and spell out the trade-offs between them. */
export function compareTexts(texts: string[], base?: string): Comparison {
  const reps = texts.map((t) => simulateText(t, base))
  const rows = [
    ['', ...reps.map((x) => x.title)],
    ['Success at peak', ...reps.map((x) => pct(x.peak.availability))],
    ['p99 at peak', ...reps.map((x) => ms(x.peak.p99Ms))],
    ['Cost per month', ...reps.map((x) => usd(x.day.avgMonthlyCostUsd))],
    ['Zone outage', ...reps.map((x) => pct(x.resilience.zoneOutage.availability))],
    ['Worst region outage', ...reps.map((x) => pct(Math.min(1, ...x.resilience.regionOutages.map((o) => o.availability))))],
    ['Breaks at', ...reps.map((x) => (x.resilience.breakingPoint.multiplier ? `×${x.resilience.breakingPoint.multiplier}` : '>×20'))],
  ]
  const table = [`| ${rows[0].join(' | ')} |`, `|${rows[0].map(() => '---').join('|')}|`, ...rows.slice(1).map((row) => `| ${row.join(' | ')} |`)].join('\n')
  const tradeoffs: string[] = []
  for (let i = 1; i < reps.length; i++) {
    const a = reps[0]
    const b = reps[i]
    const dc = b.day.avgMonthlyCostUsd - a.day.avgMonthlyCostUsd
    if (Math.abs(dc) > 0.05 * Math.max(1, a.day.avgMonthlyCostUsd)) tradeoffs.push(`"${b.title}" costs ${usd(Math.abs(dc))} a month ${dc > 0 ? 'more' : 'less'} than "${a.title}".`)
    const dl = b.peak.p99Ms - a.peak.p99Ms
    if (Math.abs(dl) > 20) tradeoffs.push(`"${b.title}" is ${ms(Math.abs(dl))} ${dl > 0 ? 'slower' : 'faster'} at p99.`)
    const dz = b.resilience.zoneOutage.availability - a.resilience.zoneOutage.availability
    if (Math.abs(dz) > 0.001) tradeoffs.push(`In a zone outage "${b.title}" keeps ${pct(b.resilience.zoneOutage.availability)} vs ${pct(a.resilience.zoneOutage.availability)}.`)
    const da = b.peak.availability - a.peak.availability
    if (Math.abs(da) > 0.0005) tradeoffs.push(`At peak "${b.title}" succeeds ${pct(b.peak.availability)} vs ${pct(a.peak.availability)}.`)
  }
  if (!tradeoffs.length) tradeoffs.push('The designs perform about the same; pick the one that is simpler to run.')
  return { designs: reps.map(({ title, link, peak, day, resilience, pros, cons, verdict }) => ({ title, link, peak, day, resilience, pros, cons, verdict })), table, tradeoffs }
}

