import { describe, expect, it } from 'vitest'
import { handleCompare, handleMcp, handleSimulate } from '../server'

const mcp = (body: unknown) => handleMcp({ method: 'POST', query: {}, body })
const parse = (r: { body: string }) => JSON.parse(r.body)

describe('MCP server', () => {
  it('initializes, lists tools and accepts the initialized notification', () => {
    const init = parse(mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }))
    expect(init.result.protocolVersion).toBe('2025-06-18')
    expect(init.result.capabilities.tools).toBeTruthy()
    expect(init.result.instructions).toMatch(/simulate_design/)
    expect(mcp({ jsonrpc: '2.0', method: 'notifications/initialized' }).status).toBe(202)
    const tools = parse(mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).result.tools.map((t: { name: string }) => t.name)
    expect(tools).toEqual(['simulate_design', 'compare_designs', 'design_language', 'example_designs'])
  })

  it('simulates a design and returns a link, a flowchart and pros and cons', () => {
    const r = parse(mcp({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'simulate_design', arguments: { design: 'users -> lb -> api -> redis [reads] -> postgres; api -> postgres [writes]' } } }))
    const text = r.result.content[0].text as string
    expect(text).toMatch(/Open the live simulation\]\(https:\/\/querystorm\.vercel\.app\/#d=/)
    expect(text).toMatch(/```mermaid/)
    expect(text).toMatch(/\*\*Pros\*\*/)
    expect(r.result.structuredContent.peak.requestsPerSec).toBeGreaterThan(0)
  })

  it('reports bad input as a tool error, and unknown methods as protocol errors', () => {
    const r = parse(mcp({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'compare_designs', arguments: { designs: ['users -> api'] } } }))
    expect(r.result.isError).toBe(true)
    expect(parse(mcp({ jsonrpc: '2.0', id: 5, method: 'nope' })).error.code).toBe(-32601)
    expect(parse(mcp('{not json')).error.code).toBe(-32700)
    const batch = parse(mcp([{ jsonrpc: '2.0', id: 6, method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/initialized' }]))
    expect(batch).toEqual([{ jsonrpc: '2.0', id: 6, result: {} }])
  })

  it('serves the language reference and examples that parse', () => {
    const lang = parse(mcp({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'design_language', arguments: {} } })).result.content[0].text
    expect(lang).toMatch(/Querystorm text/)
    const ex = parse(mcp({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'example_designs', arguments: {} } })).result.content[0].text
    expect(ex).toMatch(/Classic 3-tier web app/)
  })
})

describe('HTTP API', () => {
  it('simulates from a query string as JSON or Markdown', () => {
    const j = handleSimulate({ method: 'GET', query: { d: 'users -> api -> postgres' }, body: undefined })
    expect(j.status).toBe(200)
    expect(j.headers['Access-Control-Allow-Origin']).toBe('*')
    expect(parse(j).verdict).toBeTruthy()
    const md = handleSimulate({ method: 'GET', query: { d: 'users -> api -> postgres', format: 'markdown' }, body: undefined })
    expect(md.headers['Content-Type']).toMatch(/markdown/)
    expect(md.body).toMatch(/\| Success \|/)
  })

  it('takes a POSTed design and explains missing input', () => {
    expect(handleSimulate({ method: 'POST', query: {}, body: { design: 'users -> api -> postgres' } }).status).toBe(200)
    expect(handleSimulate({ method: 'POST', query: {}, body: '{"design":"users -> api"}' }).status).toBe(200)
    expect(handleSimulate({ method: 'GET', query: {}, body: undefined }).status).toBe(400)
  })

  it('compares designs', () => {
    const r = handleCompare({ method: 'GET', query: { d: ['title: A; users -> api -> postgres', 'title: B; users -> lb -> api -> postgres; postgres: sql multiaz'] }, body: undefined })
    expect(r.status).toBe(200)
    expect(parse(r).tradeoffs.length).toBeGreaterThan(0)
    expect(handleCompare({ method: 'GET', query: { d: 'users -> api' }, body: undefined }).status).toBe(400)
  })
})

describe('published AI docs', () => {
  it('llms-full.txt matches the guide the server generates', async () => {
    const { LANGUAGE, exampleDesigns } = await import('../server')
    const { fullGuide } = await import('../guide')
    const published = (await import('../../../public/llms-full.txt?raw')).default
    expect(published).toBe(fullGuide(LANGUAGE, exampleDesigns()))
  })

  it('openapi.json and server.json point at the live endpoints', async () => {
    const openapi = JSON.parse((await import('../../../public/openapi.json?raw')).default)
    expect(Object.keys(openapi.paths)).toEqual(['/api/simulate', '/api/compare'])
    const server = JSON.parse((await import('../../../server.json?raw')).default)
    expect(server.remotes[0].url).toBe('https://querystorm.vercel.app/api/mcp')
  })
})

describe('money in reports', () => {
  it('shows small amounts in cents instead of rounding them to $0', async () => {
    const { simulateText } = await import('../report')
    const r = simulateText('users: client @nyc users=200k rpm=2\nusers -> lb -> api -> redis [reads] -> postgres\napi -> postgres [writes]')
    const line = r.pros.find((p) => p.includes('per million'))
    expect(line).toBeDefined()
    expect(line).not.toMatch(/\(\$0 per million/)
    expect(line).toMatch(/\(\$\d+\.\d{2} per million/)
  })
})
