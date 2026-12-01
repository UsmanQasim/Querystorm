// Lessons build their boards up a part or two at a time: the users and the first
// thing they reach, then each next part in the order requests travel, with a line
// on what it is and why it is there. Pure, so it is tested for every lesson.
import { CATALOG } from './sim/catalog'
import type { Graph } from './sim/scenarios'

/** Fewer new parts than this and the step just shows its board. */
const MIN_PARTS = 3
/** At most this many reveals per step, so big boards still move along. */
const MAX_GROUPS = 6

/**
 * The order to reveal a board's new parts in, as groups of node ids.
 * `prev` is what the learner saw before this step (null for the first board).
 * Returns [] when the step is small enough to show at once.
 */
export function buildGroups(prev: Graph | null, full: Graph): string[][] {
  const had = new Set(prev?.nodes.map((n) => n.id) ?? [])
  const parts = full.nodes.filter((n) => !had.has(n.id))
  if (parts.length < MIN_PARTS) return []
  const isNew = new Set(parts.map((n) => n.id))
  // breadth-first from the users and anything already on the board, following requests
  const out = new Map<string, string[]>()
  for (const e of full.edges) out.set(e.source, [...(out.get(e.source) ?? []), e.target])
  const starts = full.nodes.filter((n) => had.has(n.id) || n.data.kind === 'client').map((n) => n.id)
  const order: string[] = []
  const seen = new Set(starts)
  const queue = [...starts]
  for (const s of starts) if (isNew.has(s)) order.push(s)
  while (queue.length) {
    const id = queue.shift()!
    for (const t of out.get(id) ?? []) {
      if (seen.has(t)) continue
      seen.add(t)
      queue.push(t)
      if (isNew.has(t)) order.push(t)
    }
  }
  // parts no request reaches (a monitoring box, a note) come last, left to right
  for (const n of [...parts].sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y)) if (!order.includes(n.id)) order.push(n.id)

  // the first reveal pairs the users with what they reach first
  const groups: string[][] = []
  const clients = order.filter((id) => full.nodes.find((n) => n.id === id)!.data.kind === 'client')
  let rest = order.filter((id) => !clients.includes(id))
  if (clients.length) {
    groups.push([...clients, ...rest.slice(0, 1)])
    rest = rest.slice(1)
  }
  const per = Math.max(1, Math.ceil(rest.length / Math.max(1, MAX_GROUPS - groups.length)))
  for (let i = 0; i < rest.length; i += per) groups.push(rest.slice(i, i + per))
  return groups.length > 1 ? groups : []
}

/** The board with only what was there before plus the first `shown` groups. */
export function partialBoard(prev: Graph | null, full: Graph, groups: string[][], shown: number): Graph {
  const keep = new Set([...(prev?.nodes.map((n) => n.id) ?? []), ...groups.slice(0, shown).flat()])
  const nodes = full.nodes.filter((n) => keep.has(n.id))
  return { ...full, nodes, edges: full.edges.filter((e) => keep.has(e.source) && keep.has(e.target)) }
}

export interface PartNote { id: string; label: string; kind: string; what: string; why: string; links: string }

/** What a revealed part is, and how it connects to what is already there. */
export function explainParts(full: Graph, ids: string[]): PartNote[] {
  const byId = new Map(full.nodes.map((n) => [n.id, n]))
  const label = (id: string) => byId.get(id)?.data.label || CATALOG[byId.get(id)!.data.kind].label
  return ids.map((id) => {
    const n = byId.get(id)!
    const def = CATALOG[n.data.kind]
    const from = full.edges.filter((e) => e.target === id).map((e) => label(e.source))
    const to = full.edges.filter((e) => e.source === id).map((e) => label(e.target))
    const list = (xs: string[]) => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)
    const links =
      n.data.kind === 'client' ? (to.length ? `They send requests to ${list(to)}.` : '')
        : from.length && to.length ? `Takes requests from ${list(from)} and passes them to ${list(to)}.`
          : from.length ? `${list(from)} ${from.length > 1 ? 'send' : 'sends'} requests here.`
            : to.length ? `Sends work to ${list(to)}.` : ''
    const what = n.data.kind === 'client' ? 'The people using the system, and how often they send requests.' : def.desc
    return { id, label: label(id), kind: def.label, what, why: n.data.kind === 'client' ? '' : def.when, links }
  })
}
