/**
 * Plain-words list of what changed between two boards: parts added or removed,
 * settings changed, connections drawn or deleted, and things broken on purpose.
 * Used for "What changed" between solution steps and "What you changed" in lessons.
 */
import { CATALOG, SIZES } from './catalog'
import { regionShort } from './regions'
import type { Chaos, GraphEdge, GraphNode, NodeConfig } from './types'

export interface Change {
  sign: '+' | '-' | '~' | '!'
  text: string
}
type Board = { nodes: GraphNode[]; edges: GraphEdge[]; chaos?: Chaos }

const FIELDS: { k: keyof NodeConfig; label: string; fmt?: (v: unknown, c: NodeConfig) => string }[] = [
  { k: 'instances', label: 'instances' },
  { k: 'size', label: 'size', fmt: (v) => SIZES[v as keyof typeof SIZES]?.label.split(' ·')[0] ?? String(v) },
  { k: 'autoscale', label: 'autoscaling', fmt: (v, c) => (v ? `on (${c.minInstances}–${c.maxInstances})` : 'off') },
  { k: 'minInstances', label: 'min instances' },
  { k: 'maxInstances', label: 'max instances' },
  { k: 'replicas', label: 'replicas' },
  { k: 'shards', label: 'shards' },
  { k: 'multiAz', label: 'Multi-AZ', fmt: (v) => (v ? 'on' : 'off') },
  { k: 'region', label: 'region', fmt: (v) => regionShort(String(v)) },
  { k: 'hitRate', label: 'hit rate', fmt: (v) => `${Math.round(Number(v) * 100)}%` },
  { k: 'pricing', label: 'pricing', fmt: (v) => ({ ondemand: 'on-demand', reserved: 'reserved', spot: 'spot' })[String(v)] ?? String(v) },
  { k: 'arch', label: 'CPU', fmt: (v) => (v === 'arm' ? 'ARM' : 'x86') },
  { k: 'consistency', label: 'consistency', fmt: (v) => String(v) },
  { k: 'rateLimit', label: 'limit', fmt: (v) => `${v}/s` },
  { k: 'latencyMs', label: 'latency', fmt: (v) => `${v} ms` },
]

const edgeName = (b: Board, e: GraphEdge) => {
  const a = b.nodes.find((n) => n.id === e.source)?.data.label ?? '?'
  const t = b.nodes.find((n) => n.id === e.target)?.data.label ?? '?'
  const f = e.data?.filter === 'read' ? ' (reads)' : e.data?.filter === 'write' ? ' (writes)' : ''
  return `${a} → ${t}${f}`
}
const edgeKey = (e: GraphEdge) => `${e.source}>${e.target}`

export function describeChanges(before: Board, after: Board, max = 8): Change[] {
  const out: Change[] = []
  const prev = new Map(before.nodes.map((n) => [n.id, n]))
  const next = new Map(after.nodes.map((n) => [n.id, n]))
  for (const n of after.nodes) {
    const p = prev.get(n.id)
    if (!p) {
      out.push({ sign: '+', text: `${n.data.label}${n.data.label !== CATALOG[n.data.kind].label ? ` (${CATALOG[n.data.kind].label})` : ''}` })
      continue
    }
    const a = p.data.config
    const b = n.data.config
    for (const f of FIELDS) {
      if (a[f.k] === b[f.k]) continue
      // min/max only matter while autoscaling, and the autoscale line already shows them when it flips
      if ((f.k === 'minInstances' || f.k === 'maxInstances') && (!b.autoscale || a.autoscale !== b.autoscale)) continue
      if (f.k === 'instances' && b.autoscale && a.autoscale) continue
      const fmt = f.fmt ?? ((v: unknown) => String(v))
      out.push({ sign: '~', text: `${n.data.label}: ${f.label} ${fmt(a[f.k], a)} → ${fmt(b[f.k], b)}` })
    }
  }
  for (const n of before.nodes) if (!next.has(n.id)) out.push({ sign: '-', text: n.data.label })

  // connections between parts that exist on both sides are the interesting ones
  const bKeys = new Map(before.edges.map((e) => [edgeKey(e), e]))
  const aKeys = new Map(after.edges.map((e) => [edgeKey(e), e]))
  for (const [k, e] of aKeys) {
    const old = bKeys.get(k)
    if (!old) out.push({ sign: '+', text: edgeName(after, e) })
    else if ((old.data?.filter ?? 'any') !== (e.data?.filter ?? 'any') || !!old.data?.breaker !== !!e.data?.breaker || (old.data?.retries ?? 0) !== (e.data?.retries ?? 0)) {
      const bits = []
      if ((old.data?.filter ?? 'any') !== (e.data?.filter ?? 'any')) bits.push(`carries ${e.data?.filter === 'read' ? 'reads only' : e.data?.filter === 'write' ? 'writes only' : 'everything'}`)
      if (!!old.data?.breaker !== !!e.data?.breaker) bits.push(`breaker ${e.data?.breaker ? 'on' : 'off'}`)
      if ((old.data?.retries ?? 0) !== (e.data?.retries ?? 0)) bits.push(`${e.data?.retries ?? 0} retries`)
      out.push({ sign: '~', text: `${edgeName(after, e).replace(/ \((reads|writes)\)$/, '')}: ${bits.join(', ')}` })
    }
  }
  for (const [k, e] of bKeys) if (!aKeys.has(k) && next.has(e.source) && next.has(e.target)) out.push({ sign: '-', text: edgeName(before, e) })

  // things broken on purpose
  const c0 = before.chaos
  const c1 = after.chaos
  if (c0 && c1) {
    const label = (id: string) => after.nodes.find((n) => n.id === id)?.data.label ?? id
    for (const id of c1.failedNodes) if (!c0.failedNodes.includes(id)) out.push({ sign: '!', text: `${label(id)} taken down` })
    for (const r of c1.failedRegions) if (!c0.failedRegions.includes(r)) out.push({ sign: '!', text: `Region ${regionShort(r)} lost` })
    for (const r of c1.failedAZs ?? []) if (!(c0.failedAZs ?? []).includes(r)) out.push({ sign: '!', text: `A zone in ${regionShort(r)} lost` })
    if (c1.trafficMult !== c0.trafficMult) out.push({ sign: '!', text: `Traffic ×${c1.trafficMult}` })
  }
  return out.length > max ? [...out.slice(0, max - 1), { sign: '~', text: `and ${out.length - max + 1} more` }] : out
}
