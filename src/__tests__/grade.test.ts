import { describe, expect, it } from 'vitest'
import { allChallenges, findChallenge } from '../sim/scenarios'
import { gradeChallenge, referenceStars } from '../grade'

describe('challenge grading', () => {
  it('every reference answer earns at least one star', () => {
    const low = allChallenges().filter((c) => referenceStars(c) < 1).map((c) => c.id)
    expect(low).toEqual([])
  }, 120_000)

  it('a board with only the users earns nothing and says why', () => {
    const ch = findChallenge('shortener') ?? allChallenges()[0]
    const g = ch.build(-1)
    const r = gradeChallenge(ch, g.nodes, g.edges)
    expect(r.stars).toBe(0)
    expect(r.score).toBeLessThan(60)
    expect(r.rounds.map((x) => x.id)).toEqual(['day', 'zone', 'surge'])
    expect(r.headline).toMatch(/Nothing is served|Not solved/)
  })

  it('grades the reference answer with numbers, a comparison and trade-offs', () => {
    const ch = allChallenges()[0]
    const g = ch.build(ch.steps.length - 1)
    const r = gradeChallenge(ch, g.nodes, g.edges)
    expect(r.stars).toBe(referenceStars(ch))
    expect(r.costRatio).toBeCloseTo(1, 5)
    expect(r.rows[0].yours).toBe(r.rows[0].reference)
    expect(r.pros.length + r.cons.length).toBeGreaterThan(0)
    expect(r.score).toBeGreaterThanOrEqual(60)
  })
})
