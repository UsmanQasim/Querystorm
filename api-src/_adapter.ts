import type { Req, Res } from '../src/ai/server'

/** The parts of Node's request and response (as Vercel passes them) that these functions use. */
type VReq = AsyncIterable<Uint8Array | string> & { method?: string; url?: string; query?: Record<string, string | string[]>; body?: unknown }
type VRes = { statusCode: number; setHeader: (k: string, v: string) => void; end: (body?: string) => void }

async function readBody(req: VReq): Promise<unknown> {
  if (req.body !== undefined) return req.body
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return undefined
  const dec = new TextDecoder()
  let raw = ''
  for await (const c of req) raw += typeof c === 'string' ? c : dec.decode(c, { stream: true })
  raw += dec.decode()
  return raw || undefined
}

function queryOf(req: VReq): Record<string, string | string[]> {
  if (req.query) return req.query
  const u = new URL(req.url ?? '/', 'http://localhost')
  const q: Record<string, string | string[]> = {}
  for (const k of new Set(u.searchParams.keys())) {
    const all = u.searchParams.getAll(k)
    q[k] = all.length > 1 ? all : all[0]
  }
  return q
}

/** Wrap a framework-free handler as a Vercel (Node) function. */
export const vercel = (handle: (r: Req) => Res) => async (req: VReq, res: VRes) => {
  try {
    const out = handle({ method: req.method ?? 'GET', query: queryOf(req), body: await readBody(req) })
    res.statusCode = out.status
    for (const [k, v] of Object.entries(out.headers)) res.setHeader(k, v)
    res.end(out.body)
  } catch (e) {
    res.statusCode = 500
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.end(JSON.stringify({ error: (e as Error).message }))
  }
}
