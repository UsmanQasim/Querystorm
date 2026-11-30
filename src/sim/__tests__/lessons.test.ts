import { describe, expect, it } from 'vitest'
import { LESSONS, LESSON_ORDER, MODULES } from '../../learn'
import { CATALOG, defaultConfig } from '../catalog'
import { DEFAULT_EDGE, step } from '../engine'
import type { Graph } from '../scenarios'
import { emptyChaos, emptyRuntime, type Chaos, type GraphNode, type NodeConfig, type NodeKind, type SimEdgeData } from '../types'

// Every lesson task must be reachable by doing what the lesson text says, and
// must not already be done on the board the lesson hands out. Each entry below
// is the learner's moves for one task, written against the lesson's own board.

type Moves = { g: Graph; chaos: Chaos }
type Solve = (m: Moves) => void

const node = (g: Graph, key: string) => {
  const n = g.nodes.find((x) => x.id === `n-${key}`)
  if (!n) throw new Error(`no node ${key}`)
  return n
}
const set = (g: Graph, key: string, patch: Partial<NodeConfig>) => {
  const n = node(g, key)
  n.data = { ...n.data, config: { ...n.data.config, ...patch } }
}
const add = (g: Graph, key: string, kind: NodeKind, patch: Partial<NodeConfig> = {}) => {
  const region = g.nodes.find((n) => n.data.kind !== 'client')?.data.config.region
  g.nodes.push({ id: `n-${key}`, type: 'sim', position: { x: 0, y: 0 }, data: { kind, label: CATALOG[kind].label, config: defaultConfig(kind, { ...(region ? { region } : {}), ...patch }) } } as GraphNode & { type: string })
}
const link = (g: Graph, a: string, b: string, data: Partial<SimEdgeData> = {}) =>
  g.edges.push({ id: `x-${a}-${b}-${g.edges.length}`, type: 'sim', source: `n-${a}`, target: `n-${b}`, data: { ...DEFAULT_EDGE, ...data } })
const unlink = (g: Graph, a: string, b: string) => {
  g.edges = g.edges.filter((e) => !(e.source === `n-${a}` && e.target === `n-${b}`))
}
const remove = (g: Graph, key: string) => {
  g.nodes = g.nodes.filter((n) => n.id !== `n-${key}`)
  g.edges = g.edges.filter((e) => e.source !== `n-${key}` && e.target !== `n-${key}`)
}
const edge = (g: Graph, a: string, b: string, patch: Partial<SimEdgeData>) => {
  const e = g.edges.find((x) => x.source === `n-${a}` && x.target === `n-${b}`)
  if (!e) throw new Error(`no edge ${a}->${b}`)
  e.data = { ...DEFAULT_EDGE, ...e.data, ...patch }
}

/** lesson id -> step index -> the learner's moves */
const SOLUTIONS: Record<string, Record<number, Solve>> = {
  latency: { 1: ({ g }) => ['lb', 'app', 'db'].forEach((k) => set(g, k, { region: 'ap-southeast-2' })) },
  scaling: {
    1: ({ g }) => {
      add(g, 'lb', 'lb')
      unlink(g, 'u', 'app')
      link(g, 'u', 'lb')
      link(g, 'lb', 'app')
      set(g, 'app', { instances: 12 })
    },
  },
  caching: {
    1: ({ g }) => {
      add(g, 'c', 'cache')
      link(g, 'app', 'c', { filter: 'read' })
      link(g, 'c', 'db')
      edge(g, 'app', 'db', { filter: 'write' })
    },
  },
  replication: {
    0: ({ g, chaos }) => { chaos.failedAZs = [node(g, 'db').data.config.region] },
    1: ({ g, chaos }) => { chaos.failedAZs = [node(g, 'db').data.config.region]; set(g, 'db', { multiAz: true }) },
  },
  queues: {
    1: ({ g }) => {
      add(g, 'q', 'queue')
      add(g, 'w', 'worker', { instances: 10 })
      link(g, 'app', 'q', { filter: 'write' })
      link(g, 'q', 'w')
      link(g, 'w', 'db')
      edge(g, 'app', 'db', { filter: 'read' })
    },
  },
  sharding: { 1: ({ g }) => set(g, 'db', { shards: 4 }) },
  cdn: {
    1: ({ g }) => {
      add(g, 'cdn', 'cdn')
      unlink(g, 'u', 'lb')
      link(g, 'u', 'cdn')
      link(g, 'cdn', 's3')
    },
  },
  retries: { 1: ({ g, chaos }) => { chaos.trafficMult = 2; edge(g, 'app', 'db', { breaker: true }) } },
  estimates: { 1: ({ g }) => set(g, 'app', { instances: 40 }) },
  replicas: { 1: ({ g }) => set(g, 'db', { replicas: 1 }) },
  consistency: { 1: ({ g }) => set(g, 'db', { consistency: 'eventual' }) },
  region: {
    0: ({ chaos }) => { chaos.failedRegions = ['us-east-1'] },
    1: ({ g, chaos }) => {
      chaos.failedRegions = ['us-east-1']
      add(g, 'lb2', 'lb', { region: 'us-west-2' })
      add(g, 'app2', 'app', { region: 'us-west-2', instances: 18 })
      link(g, 'dns', 'lb2')
      link(g, 'lb2', 'app2')
      link(g, 'app2', 'db')
    },
  },
  slowdeps: {
    1: ({ g }) => {
      add(g, 'q', 'queue')
      add(g, 'w', 'worker', { instances: 6 })
      link(g, 'app', 'q', { filter: 'write' })
      link(g, 'q', 'w')
      link(g, 'w', 'mail')
      unlink(g, 'app', 'mail')
    },
  },
  fanout: {
    0: ({ chaos }) => { chaos.failedNodes = ['n-an'] },
    1: ({ g, chaos }) => {
      chaos.failedNodes = ['n-an']
      add(g, 't', 'pubsub')
      link(g, 'app', 't', { filter: 'write' })
      for (const k of ['mail', 'idx', 'an']) {
        link(g, 't', k, { mode: 'all' })
        unlink(g, 'app', k)
      }
    },
  },
  functions: {
    1: ({ g }) => {
      add(g, 'ctr', 'container')
      link(g, 'gw', 'ctr')
      link(g, 'ctr', 'db')
      remove(g, 'fn')
    },
  },
  daycost: { 1: ({ g }) => set(g, 'app', { autoscale: true, minInstances: 12, maxInstances: 45 }) },
  bill: {
    1: ({ g }) => {
      set(g, 'app', { pricing: 'reserved' })
      set(g, 'db', { pricing: 'reserved' })
      set(g, 'w', { pricing: 'spot' })
    },
  },
}

/** run the board to a steady state at `time` (sim seconds) and evaluate a task */
function evaluate(g: Graph, chaos: Chaos, time: number) {
  let runtime = emptyRuntime()
  let out = step({ nodes: g.nodes, edges: g.edges, chaos, runtime, time: time - 3600, dt: 60 })
  for (let t = time - 3600 + 60; t <= time; t += 60) {
    out = step({ nodes: g.nodes, edges: g.edges, chaos, runtime, time: t, dt: 60 })
    runtime = out.runtime
  }
  return out.result
}

const clone = (g: Graph): Graph => JSON.parse(JSON.stringify(g))
/** the board in force at step i: the latest board at or before it */
function boardAt(lessonId: string, i: number): Graph {
  const l = LESSONS.find((x) => x.id === lessonId)!
  for (let s = i; s >= 0; s--) if (l.steps[s].board) return l.steps[s].board!()
  throw new Error('lesson has no board')
}
// lessons start at 09:00 and play on; check a calm hour and the busiest one
const TIMES = [4 * 3600, 10 * 3600, 12 * 3600, 16 * 3600]

describe('lessons', () => {
  it('every lesson is in exactly one module, and every module lesson exists', () => {
    const ids = LESSONS.map((l) => l.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect([...LESSON_ORDER].sort()).toEqual([...ids].sort())
    for (const m of MODULES) for (const id of m.lessons) expect(ids).toContain(id)
  })

  for (const lesson of LESSONS) {
    describe(lesson.title, () => {
      it('starts with a board and has outcomes and key ideas', () => {
        expect(lesson.steps[0].board, 'first step needs a board').toBeTruthy()
        expect(lesson.outcomes?.length ?? 0).toBeGreaterThan(0)
        expect(lesson.level).toBeTruthy()
      })
      lesson.steps.forEach((st, i) => {
        if (!st.task) return
        it(`step ${i + 1} (${st.title}) is not done on arrival, and is done after the moves the text describes`, () => {
          const solve = SOLUTIONS[lesson.id]?.[i]
          expect(solve, 'missing solution in lessons.test.ts').toBeTruthy()
          // on arrival: the board as handed out, with whatever chaos earlier steps asked for
          const before: Moves = { g: boardAt(lesson.id, i), chaos: emptyChaos() }
          for (let s = 0; s < i; s++) if (!lesson.steps[s + 1]?.board) SOLUTIONS[lesson.id]?.[s]?.({ g: clone(before.g), chaos: before.chaos })
          const pre = evaluate(before.g, before.chaos, TIMES[0])
          expect(st.task!.done({ nodes: before.g.nodes, edges: before.g.edges, result: pre, chaos: before.chaos }), 'already done on arrival').toBe(false)
          // after the moves
          const after: Moves = { g: clone(boardAt(lesson.id, i)), chaos: emptyChaos() }
          solve!(after)
          for (const t of TIMES) {
            const r = evaluate(after.g, after.chaos, t)
            expect(st.task!.done({ nodes: after.g.nodes, edges: after.g.edges, result: r, chaos: after.chaos }), `not done at ${t / 3600}:00 — p99 ${r.totals.p99.toFixed(0)} ms, avail ${(r.totals.availability * 100).toFixed(2)}%`).toBe(true)
          }
        })
      })
    })
  }
})
