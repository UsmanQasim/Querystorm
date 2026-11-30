// Grading a challenge answer: the 24-hour test against the targets, the design
// checks, and two stress rounds (a zone outage and twice the traffic). Pure: no
// React, no store, so it is unit-tested against every reference solution.
import { analyze } from './ai/report'
import { steadyState } from './sim/analysis'
import { runDay, type DayReport } from './sim/engine'
import { GLOBAL } from './sim/regions'
import { emptyChaos, type GraphEdge, type GraphNode } from './sim/types'
import type { Challenge } from './sim/challenges'
import { fmtMoney, fmtMs, fmtPct } from './format'

export interface GradeRow { k: string; target: string; yours: string; reference: string; ok: boolean }
export interface Round { id: 'day' | 'zone' | 'surge'; title: string; test: string; result: string; ok: boolean }
export interface Grade {
  stars: 0 | 1 | 2 | 3
  /** 0 to 100: targets 40, design checks 20, zone outage 20, twice the traffic 20 */
  score: number
  rows: GradeRow[]
  checks: { label: string; why: string; ok: boolean }[]
  rounds: Round[]
  pros: string[]
  cons: string[]
  /** your average monthly cost over the reference answer's; below 1 is cheaper */
  costRatio: number | null
  referenceStars: 0 | 1 | 2 | 3
  headline: string
  day: DayReport
}

interface Measured { day: DayReport; zone: number; surge: { availability: number; p99: number } }

function measure(nodes: GraphNode[], edges: GraphEdge[]): Measured {
  const chaos = emptyChaos()
  const day = runDay(nodes, edges, chaos, 60)
  const regions = [...new Set(nodes.filter((n) => n.data.kind !== 'client' && n.data.config.region !== GLOBAL).map((n) => n.data.config.region))]
  const zone = regions.length ? steadyState(nodes, edges, { ...chaos, failedAZs: regions }).totals.availability : 0
  const s = steadyState(nodes, edges, chaos, 2).totals
  return { day, zone, surge: { availability: s.offered > 0 ? s.availability : 0, p99: s.p99 } }
}

const ZONE_MIN = 0.99
const SURGE_MIN = 0.99
const SURGE_P99 = 1.5

function judge(ch: Challenge, m: Measured, checksOk: boolean[]) {
  const t = ch.targets
  const d = m.day
  const served = d.dayAvailability > 0
  const targetOk = [
    served && d.dayP99 <= t.p99,
    d.dayAvailability >= t.availability,
    served && d.avgMonthlyCost <= t.budget,
    ...(t.backlogSec ? [d.maxBacklogSec <= t.backlogSec] : []),
  ]
  const zoneOk = m.zone >= ZONE_MIN
  const surgeOk = m.surge.availability >= SURGE_MIN && m.surge.p99 <= t.p99 * SURGE_P99
  const base = targetOk.every(Boolean) && checksOk.every(Boolean)
  const stars = (!base ? 0 : !zoneOk ? 1 : !surgeOk ? 2 : 3) as Grade['stars']
  const share = (xs: boolean[]) => (xs.length ? xs.filter(Boolean).length / xs.length : 1)
  const score = Math.round(40 * share(targetOk) + 20 * share(checksOk) + (zoneOk ? 20 : 0) + (surgeOk ? 20 : 0))
  return { targetOk, zoneOk, surgeOk, base, stars, score }
}

const refCache = new Map<string, { m: Measured; stars: Grade['stars'] }>()
function reference(ch: Challenge) {
  const hit = refCache.get(ch.id)
  if (hit) return hit
  const g = ch.build(ch.steps.length - 1)
  const m = measure(g.nodes, g.edges)
  const stars = judge(ch, m, ch.checks.map((c) => c.test(g))).stars
  const out = { m, stars }
  refCache.set(ch.id, out)
  return out
}

export function gradeChallenge(ch: Challenge, nodes: GraphNode[], edges: GraphEdge[]): Grade {
  const m = measure(nodes, edges)
  const checks = ch.checks.map((c) => ({ label: c.label, why: c.why, ok: c.test({ nodes, edges }) }))
  const j = judge(ch, m, checks.map((c) => c.ok))
  const ref = reference(ch)
  const t = ch.targets
  const d = m.day
  const rd = ref.m.day
  const lat = (x: DayReport) => (x.dayAvailability > 0 ? fmtMs(x.dayP99) : 'nothing served')
  const mins = (s: number) => (s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`)
  const rows: GradeRow[] = [
    { k: 'p99 latency', target: `≤ ${t.p99} ms`, yours: lat(d), reference: lat(rd), ok: j.targetOk[0] },
    { k: 'Availability', target: `≥ ${fmtPct(t.availability, 2)}`, yours: fmtPct(d.dayAvailability, 3), reference: fmtPct(rd.dayAvailability, 3), ok: j.targetOk[1] },
    { k: 'Monthly cost', target: `≤ ${fmtMoney(t.budget)}`, yours: fmtMoney(d.avgMonthlyCost), reference: fmtMoney(rd.avgMonthlyCost), ok: j.targetOk[2] },
    ...(t.backlogSec ? [{ k: 'Queue delay', target: `≤ ${mins(t.backlogSec)}`, yours: mins(d.maxBacklogSec), reference: mins(rd.maxBacklogSec), ok: j.targetOk[3] }] : []),
  ]
  const missed = rows.filter((r) => !r.ok).length + checks.filter((c) => !c.ok).length
  const rounds: Round[] = [
    { id: 'day', title: 'A full day', test: 'Every target and design check over 24 simulated hours', result: j.base ? 'Passed' : `${missed} to fix`, ok: j.base },
    { id: 'zone', title: 'A zone goes down', test: `One availability zone fails in every region; at least ${fmtPct(ZONE_MIN, 0)} of requests must still succeed`, result: `${fmtPct(m.zone, 2)} succeed`, ok: j.zoneOk },
    { id: 'surge', title: 'Twice the traffic', test: `Double the busiest hour; at least ${fmtPct(SURGE_MIN, 0)} succeed with p99 under ${Math.round(t.p99 * SURGE_P99)} ms`, result: m.surge.availability > 0 ? `${fmtPct(m.surge.availability, 2)} succeed, p99 ${fmtMs(m.surge.p99)}` : 'nothing served', ok: j.surgeOk },
  ]
  // the board's nodes and edges carry React Flow fields the analysis does not read
  const a = analyze({ title: ch.title, provider: 'aws', nodes, edges } as unknown as Parameters<typeof analyze>[0], { quick: true })
  const costRatio = rd.avgMonthlyCost > 0 && d.dayAvailability > 0 ? d.avgMonthlyCost / rd.avgMonthlyCost : null
  const headline =
    j.stars === 3 ? 'Three stars: it meets every target, shrugs off a zone outage and handles twice the traffic.'
      : j.stars === 2 ? 'Two stars: it passes and survives a zone outage. Make it handle twice the traffic for the third.'
        : j.stars === 1 ? 'Solved. Now make it survive a zone outage for the second star.'
          : d.dayAvailability <= 0 ? 'Nothing is served yet. Connect the users to something that answers them.'
            : `Not solved yet: ${missed} ${missed === 1 ? 'thing' : 'things'} to fix.`
  return { stars: j.stars, score: j.score, rows, checks, rounds, pros: a.pros, cons: a.cons, costRatio, referenceStars: ref.stars, headline, day: d }
}

/** Stars the reference answer earns, for tests and the problem list. */
export function referenceStars(ch: Challenge) {
  return reference(ch).stars
}
