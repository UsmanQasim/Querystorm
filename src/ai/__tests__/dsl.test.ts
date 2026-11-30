import { describe, expect, it } from 'vitest'
import { CHALLENGES } from '../../sim/challenges'
import { TEMPLATES } from '../../sim/scenarios'
import type { GraphEdge, GraphNode } from '../../sim/types'
import { decodeLinkText, designLink, parseDesign, toMermaid, writeDesign } from '../dsl'
import { compareTexts, simulateText } from '../report'

const kinds = (t: string) => parseDesign(t).design.nodes.map((n) => n.data.kind)

describe('Querystorm text', () => {
  it('reads a one-line design made only of component names', () => {
    const { design, warnings } = parseDesign('users -> lb -> api -> redis -> postgres')
    expect(warnings).toEqual([])
    expect(design.nodes.map((n) => n.data.kind)).toEqual(['client', 'lb', 'app', 'cache', 'sql'])
    expect(design.nodes.map((n) => n.data.label)).toEqual(['Users', 'Load Balancer', 'API', 'Redis', 'Postgres'])
    expect(design.edges).toHaveLength(4)
  })

  it('reads declarations, settings, regions and per-hop options', () => {
    const { design, warnings } = parseDesign(`title: Shop
      users: client "Shoppers" @london users=1.5m rpm=2 reads=90% kb=12 pattern=spike
      api: app "Shop API" autoscale=4..40 size=L arm reserved
      db: postgres size=XL multiaz replicas=2
      users -> lb -> api
      api -> redis [reads] -> db
      api -> db [writes, retries=2, breaker]`)
    expect(warnings).toEqual([])
    expect(design.title).toBe('Shop')
    const by = (label: string) => design.nodes.find((n) => n.data.label === label)!
    const u = by('Shoppers').data.config
    expect([u.users, u.reqPerUserMin, u.readRatio, u.payloadKB, u.pattern, u.region]).toEqual([1_500_000, 2, 0.9, 12, 'spike', 'city-london'])
    const api = by('Shop API').data.config
    expect([api.autoscale, api.minInstances, api.maxInstances, api.size, api.arch, api.pricing, api.region]).toEqual([true, 4, 40, 'L', 'arm', 'reserved', 'eu-west-1'])
    const db = by('Postgres')
    expect(db.data.kind).toBe('sql')
    expect([db.data.config.multiAz, db.data.config.replicas, db.data.config.size]).toEqual([true, 2, 'XL'])
    const e = (a: string, b: string) => design.edges.find((x) => x.source === by(a).id && x.target === by(b).id)!
    expect(e('Shop API', 'Redis').data.filter).toBe('read')
    expect(e('Redis', 'Postgres').data.filter).toBe('any')
    expect(e('Shop API', 'Postgres').data).toMatchObject({ filter: 'write', retries: 2, breaker: true })
  })

  it('accepts semicolons and URL encoding, so a whole design fits in a link', () => {
    const text = 'title: Tiny; users: client users=10k; users -> api -> dynamodb'
    expect(kinds(decodeLinkText(encodeURIComponent(text)))).toEqual(['client', 'app', 'nosql'])
    expect(kinds(decodeLinkText(text.replace(/ /g, '+')))).toEqual(['client', 'app', 'nosql'])
    const link = designLink('https://querystorm.vercel.app', text)
    expect(link.startsWith('https://querystorm.vercel.app/#d=')).toBe(true)
    expect(kinds(decodeLinkText(link.split('#d=')[1]))).toEqual(['client', 'app', 'nosql'])
  })

  it('explains what it could not use instead of failing', () => {
    const { design, warnings } = parseDesign('users -> frobnicator -> postgres\napi: app size=XXL\nhello')
    expect(design.nodes.map((n) => n.data.kind).sort()).toEqual(['app', 'client', 'sql'])
    expect(warnings.join(' ')).toMatch(/frobnicator/)
    expect(warnings.join(' ')).toMatch(/size must be/)
    expect(warnings.join(' ')).toMatch(/Ignored "hello"/)
  })

  // every built-in design survives being written as text and read back
  const shape = (g: { nodes: GraphNode[]; edges: GraphEdge[] }) => {
    const label = (id: string) => g.nodes.find((n) => n.id === id)!.data.label
    return {
      nodes: g.nodes.map((n) => {
        const c = n.data.config
        return [n.data.kind, n.data.label, c.region, c.size, c.autoscale ? `${c.minInstances}..${c.maxInstances}` : c.instances, c.replicas, c.shards, c.multiAz, c.hitRate, c.users, c.reqPerUserMin, c.readRatio, c.pricing, c.arch, c.consistency].join('|')
      }).sort(),
      edges: g.edges.map((e) => `${label(e.source)}>${label(e.target)}:${e.data?.filter}:${e.data?.mode}:${e.data?.retries ?? 0}:${!!e.data?.breaker}`).sort(),
    }
  }
  const boards = [
    ...TEMPLATES.slice(1).map((t) => [`template ${t.id}`, t.build()] as const),
    ...CHALLENGES.map((c) => [`problem ${c.id}`, c.build(c.steps.length - 1)] as const),
  ]
  it.each(boards)('%s round-trips through text', (_, g) => {
    const back = parseDesign(writeDesign({ title: 'x', nodes: g.nodes, edges: g.edges })).design
    expect(shape(back)).toEqual(shape(g))
  })

  it('draws a Mermaid flowchart', () => {
    const m = toMermaid(parseDesign('users -> lb -> api -> postgres').design)
    expect(m.split('\n')[0]).toBe('flowchart LR')
    expect(m).toMatch(/n_postgres\[\("Postgres"\)\]/)
    expect(m).toMatch(/n_api --> n_postgres/)
  })
})

describe('reports for AI tools', () => {
  it('turns a design into numbers, pros, cons and a link', () => {
    const r = simulateText('title: Fleet; users: client users=300k rpm=2; api: app autoscale=4..60; db: postgres multiaz; users -> lb -> api -> redis [reads] -> db; api -> db [writes]')
    expect(r.peak.availability).toBeGreaterThanOrEqual(0.999)
    expect(r.resilience.zoneOutage.availability).toBeGreaterThanOrEqual(0.999)
    expect(r.pros.length).toBeGreaterThan(2)
    expect(r.cons.join(' ')).toMatch(/region/)
    expect(r.link).toMatch(/#d=/)
    expect(r.mermaid).toMatch(/flowchart LR/)
  })

  it('calls out a single point of failure', () => {
    const r = simulateText('users: client users=50k; users -> api -> postgres')
    expect(r.cons.join(' ')).toMatch(/zone/)
    expect(r.verdict).toMatch(/zone|Not ready/)
  })

  it('compares designs and states the trade-offs', () => {
    const c = compareTexts(['title: A; users -> api -> postgres', 'title: B; users -> lb -> api -> postgres; api: app instances=4; postgres: sql multiaz'])
    expect(c.table).toMatch(/\| Success at peak \|/)
    expect(c.tradeoffs.join(' ')).toMatch(/"B"/)
  })
})
