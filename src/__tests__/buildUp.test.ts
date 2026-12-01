import { describe, expect, it } from 'vitest'
import { LESSONS } from '../learn'
import { stepBuild } from '../store'
import { explainParts, partialBoard } from '../buildUp'

describe('lessons build their boards up part by part', () => {
  const cases = LESSONS.flatMap((l) => l.steps.map((_, i) => [l, i] as const)).filter(([l, i]) => l.steps[i].board)

  it.each(cases.map(([l, i]) => [`${l.id} step ${i + 1}`, l, i] as const))('%s reveals every new part once, in request order', (_, l, i) => {
    const sb = stepBuild(l, i)!
    if (!sb.groups.length) return
    const had = new Set(sb.prev?.nodes.map((n) => n.id) ?? [])
    const fresh = sb.full.nodes.filter((n) => !had.has(n.id)).map((n) => n.id).sort()
    expect(sb.groups.flat().sort()).toEqual(fresh)
    expect(sb.groups.length).toBeGreaterThan(1)
    expect(sb.groups.length).toBeLessThanOrEqual(6)
    // a first board starts with the users and what they reach first: one or two parts at a time
    if (!sb.prev) expect(sb.groups[0].some((id) => sb.full.nodes.find((n) => n.id === id)!.data.kind === 'client')).toBe(true)
    // every partial board only connects parts that are on it, and the last one is the whole board
    for (let k = 1; k <= sb.groups.length; k++) {
      const b = partialBoard(sb.prev, sb.full, sb.groups, k)
      const ids = new Set(b.nodes.map((n) => n.id))
      expect(b.edges.every((e) => ids.has(e.source) && ids.has(e.target))).toBe(true)
    }
    expect(partialBoard(sb.prev, sb.full, sb.groups, sb.groups.length).nodes.length).toBe(sb.full.nodes.length)
    for (const p of explainParts(sb.full, sb.groups.flat())) expect(p.what.length).toBeGreaterThan(10)
  })

  it('the read replicas lesson starts with two parts and adds one at a time', () => {
    const sb = stepBuild(LESSONS.find((l) => l.id === 'replicas')!, 0)!
    expect(sb.groups.map((g) => g.length)).toEqual([2, 1, 1])
    expect(explainParts(sb.full, sb.groups[1])[0].links).toMatch(/Takes requests from Load Balancer and passes them to Postgres/)
  })
})
