import { CATALOG, catVars } from '../sim/catalog'
import { nodeHeight } from '../sim/grid'
import type { Challenge } from '../sim/scenarios'

const NW = 180
const NH = 54
export function MiniBoard({ nodes, edges }: { nodes: ReturnType<Challenge['build']>['nodes']; edges: ReturnType<Challenge['build']>['edges'] }) {
  if (!nodes.length) return null
  // boards centre each box on its row line; the mini boxes keep those centres so rows stay level
  const at = new Map(nodes.map((n) => [n.id, { x: n.position.x, y: Math.round(n.position.y + nodeHeight(n.data.kind) / 2 - NH / 2) }]))
  const xs = [...at.values()].map((p) => p.x)
  const ys = [...at.values()].map((p) => p.y)
  const minX = Math.min(...xs) - 16
  const minY = Math.min(...ys) - 16
  const w = Math.max(...xs) + NW + 16 - minX
  const h = Math.max(...ys) + NH + 16 - minY
  return (
    <svg className="mini-board" style={{ maxWidth: Math.round(w * 0.78) }} viewBox={`${minX} ${minY} ${w} ${h}`} role="img" aria-label={`Diagram: ${nodes.map((n) => n.data.label || CATALOG[n.data.kind].label).join(', ')}`}>
      <defs>
        <marker id="mb-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--line-2)" />
        </marker>
      </defs>
      {edges.map((e) => {
        const a = at.get(e.source)
        const b = at.get(e.target)
        if (!a || !b) return null
        let d: string
        if (Math.abs(b.x - a.x) < NW) {
          // same column: straight down or up between the boxes
          const down = b.y > a.y
          const y1 = down ? a.y + NH : a.y
          const y2 = down ? b.y - 2 : b.y + NH + 2
          d = `M${a.x + NW / 2},${y1} L${b.x + NW / 2},${y2}`
        } else if (b.x < a.x) {
          d = `M${a.x + NW / 2},${a.y + NH} C${a.x + NW / 2},${a.y + NH + 60} ${b.x + NW / 2},${b.y + NH + 60} ${b.x + NW / 2},${b.y + NH}`
        } else {
          const x1 = a.x + NW
          const y1 = a.y + NH / 2
          const x2 = b.x
          const y2 = b.y + NH / 2
          d = `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2 - 2},${y2}`
        }
        const async = e.data?.mode === 'all'
        return <path key={e.id} d={d} fill="none" stroke="var(--line-2)" strokeWidth={2} strokeDasharray={async ? '6 5' : undefined} markerEnd="url(#mb-arrow)" />
      })}
      {nodes.map((n) => {
        const label = n.data.label || CATALOG[n.data.kind].label
        const short = label.length > 17 ? label.slice(0, 16) + '…' : label
        return (
          <g key={n.id} transform={`translate(${at.get(n.id)!.x},${at.get(n.id)!.y})`} style={catVars(n.data.kind) as React.CSSProperties}>
            <rect width={NW} height={NH} rx={10} fill="var(--cat)" stroke="var(--outline)" strokeWidth={1.5} />
            <text x={12} y={21} className="mb-kind">{CATALOG[n.data.kind].label}</text>
            <text x={12} y={42} className="mb-label">{short}</text>
            <title>{label}</title>
          </g>
        )
      })}
    </svg>
  )
}
