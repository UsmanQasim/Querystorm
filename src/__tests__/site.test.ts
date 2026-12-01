// Moving Querystorm to its own domain should mean editing src/site.ts and the
// public files this test names, and nothing else.
import { describe, expect, it } from 'vitest'
import { MCP_URL, SITE_URL } from '../site'

// every source file, as text, keyed by path
const sources = import.meta.glob(['../**/*.{ts,tsx}', '../../api-src/**/*.ts', '!../**/__tests__/**', '!../site.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
// public files that AI assistants and search engines read; they cannot import, so they spell the address out
const published = import.meta.glob(['../../public/{llms.txt,llms-full.txt,openapi.json,sitemap.xml,robots.txt}', '../../server.json', '../../index.html'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('the site address lives in one place', () => {
  it('src/site.ts defines the site and MCP addresses', () => {
    expect(SITE_URL).toMatch(/^https:\/\/[a-z0-9.-]+$/)
    expect(MCP_URL).toBe(`${SITE_URL}/api/mcp`)
  })

  it('no source file writes the address by hand', () => {
    const offenders = Object.entries(sources).filter(([, text]) => /https:\/\/querystorm\.[a-z.]+/.test(text)).map(([path]) => path)
    expect(offenders).toEqual([])
  })

  it('every published file points at SITE_URL', () => {
    expect(Object.keys(published).length).toBeGreaterThanOrEqual(6)
    // list every stale file at once, so a domain move is one pass through them
    const stale = Object.entries(published)
      .filter(([, text]) => [...text.matchAll(/https:\/\/(querystorm\.[a-z.]+)/g)].some((m) => `https://${m[1]}` !== SITE_URL))
      .map(([path]) => path.replace(/^(\.\.\/)+/, ''))
    expect(stale).toEqual([])
  })
})
