/**
 * Board layout shared by templates, lessons and problems.
 *
 * Designs are written on a grid of columns and rows. A row is a centre line:
 * every box on a row is centred on it, whatever its height, so connections
 * between neighbours run straight. Columns leave room for the traffic labels
 * on connections.
 */
import { CATALOG } from './catalog'
import type { GraphNode, NodeKind } from './types'

export const COL_W = 300
export const ROW_H = 230
export const NODE_W = 210

/** typical rendered height of a box on the board, by kind (px) */
export function nodeHeight(k: NodeKind): number {
  switch (k) {
    case 'client': return 130
    case 'lb': case 'gateway': case 'dns': case 'waf': case 'auth': case 'edgefn': return 110
    case 'queue': case 'pubsub': case 'cdn': return 130
    case 'cache': return 190
    case 'sql': return 185
    case 'nosql': case 'globaldb': case 'storage': case 'notify': case 'external': case 'serverless': case 'ratelimiter': case 'stream': return 150
    default: return CATALOG[k]?.scalable ? 175 : 150
  }
}

/** top-left position for a box of this kind whose centre sits on (col, row) */
export const gridPos = (kind: NodeKind, col: number, row: number) => ({ x: Math.round(col * COL_W), y: Math.round(row * ROW_H - nodeHeight(kind) / 2) })

type G = { nodes: GraphNode[] }

/**
 * Push boxes down just enough that none overlap. Boxes that already clear
 * each other do not move.
 */
export function untangle<T extends G>(g: T): T {
  const placed: { n: GraphNode; y: number }[] = []
  const sorted = [...g.nodes].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
  const at = new Map<string, number>()
  for (const n of sorted) {
    let y = n.position.y
    const h = nodeHeight(n.data.kind)
    for (let again = true; again; ) {
      again = false
      for (const p of placed) {
        const ph = nodeHeight(p.n.data.kind)
        if (Math.abs(p.n.position.x - n.position.x) < NODE_W + 10 && y < p.y + ph + 24 && y + h + 24 > p.y) {
          y = p.y + ph + 24
          again = true
        }
      }
    }
    at.set(n.id, y)
    placed.push({ n, y })
  }
  return { ...g, nodes: g.nodes.map((n) => ({ ...n, position: { x: n.position.x, y: at.get(n.id)! } })) }
}

/**
 * Lay out a graph left to right in the order requests flow: each box one column
 * right of its furthest parent, each column a stack centred on the same line.
 * Used for designs that arrive without positions (text, AI tools).
 */
export function autoLayout<T extends { nodes: GraphNode[]; edges: { source: string; target: string }[] }>(g: T): T {
  const rank = new Map<string, number>(g.nodes.map((n) => [n.id, 0]))
  for (let pass = 0; pass < g.nodes.length; pass++) {
    let changed = false
    for (const e of g.edges) {
      const r = (rank.get(e.source) ?? 0) + 1
      if (rank.has(e.target) && r > (rank.get(e.target) ?? 0) && r < g.nodes.length) {
        rank.set(e.target, r)
        changed = true
      }
    }
    if (!changed) break
  }
  const cols = new Map<number, GraphNode[]>()
  for (const n of g.nodes) {
    const r = rank.get(n.id) ?? 0
    if (!cols.has(r)) cols.set(r, [])
    cols.get(r)!.push(n)
  }
  const GAP = 40
  const pos = new Map<string, { x: number; y: number }>()
  cols.forEach((list, r) => {
    const hs = list.map((n) => nodeHeight(n.data.kind))
    const total = hs.reduce((a, b) => a + b, 0) + GAP * (list.length - 1)
    let y = -total / 2
    list.forEach((n, i) => {
      pos.set(n.id, { x: r * COL_W, y: Math.round(y) })
      y += hs[i] + GAP
    })
  })
  return { ...g, nodes: g.nodes.map((n) => ({ ...n, position: pos.get(n.id)! })) }
}
