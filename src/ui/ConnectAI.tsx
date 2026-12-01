import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useApp } from '../store'
import { designLink, writeDesign } from '../ai/dsl'
import { DialogToast } from './Bank'

export const MCP_URL = 'https://querystorm.vercel.app/api/mcp'
const SITE = 'https://querystorm.vercel.app'
const TRY_PROMPT = 'Design a URL shortener for 10 million users and simulate it with Querystorm. Compare a cache with read replicas and show me the pros and cons of each.'

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)))
const CURSOR_LINK = `cursor://anysphere.cursor-deeplink/mcp/install?name=querystorm&config=${encodeURIComponent(b64(JSON.stringify({ url: MCP_URL })))}`
const VSCODE_LINK = `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: 'querystorm', type: 'http', url: MCP_URL }))}`
const JSON_CONFIG = JSON.stringify({ mcpServers: { querystorm: { url: MCP_URL } } }, null, 2)

function copy(text: string, what: string) {
  const toast = useApp.getState().showToast
  navigator.clipboard?.writeText(text).then(() => toast(`${what} copied`), () => toast('Could not reach the clipboard; select the text instead'))
}

/** What to send an assistant about the board on screen. */
function boardPrompt() {
  const s = useApp.getState()
  const text = writeDesign({ title: s.title, nodes: s.nodes, edges: s.edges })
  const base = /^https?:\/\/(localhost|127\.)/.test(location.origin) ? SITE : `${location.origin}${location.pathname}`
  const link = designLink(base, text)
  const ask = 'Review this system design. Explain its pros and cons, the biggest risk, what breaks first as traffic grows, and the one change you would make next. If you have the Querystorm tools, simulate it and compare it with your improved version.'
  const full = `${ask}\n\nThe design, in Querystorm text (syntax: ${SITE}/llms-full.txt):\n\n${text}\n\nLive simulation: ${link}`
  // address bars cope with a few thousand characters; past that, send the link alone
  return full.length < 6000 ? full : `${ask}\n\nLive simulation of the design: ${link}`
}

interface Client { name: string; how: ReactNode; action?: { label: string; href: string }; copyText?: { label: string; text: string } }

const CLIENTS: Client[] = [
  {
    name: 'Claude',
    how: <>Web, desktop and mobile. Open <b>Customize → Connectors</b>, choose <b>+ Add → Add custom connector</b>, name it Querystorm and paste the address. Free plans can add one custom connector.</>,
    action: { label: 'Open Claude', href: 'https://claude.ai' },
    copyText: { label: 'Copy address', text: MCP_URL },
  },
  {
    name: 'ChatGPT',
    how: <>Turn on developer mode in ChatGPT's settings, then add a connector with the address. For a custom GPT, add an action and import <code>{SITE}/openapi.json</code>.</>,
    action: { label: 'Open ChatGPT', href: 'https://chatgpt.com' },
    copyText: { label: 'Copy address', text: MCP_URL },
  },
  { name: 'Cursor', how: <>One click: Cursor asks you to confirm, then the tools are there in the agent.</>, action: { label: 'Add to Cursor', href: CURSOR_LINK }, copyText: { label: 'Copy JSON', text: JSON_CONFIG } },
  { name: 'VS Code', how: <>One click for GitHub Copilot's agent mode. VS Code asks you to confirm.</>, action: { label: 'Add to VS Code', href: VSCODE_LINK }, copyText: { label: 'Copy address', text: MCP_URL } },
  { name: 'Claude Code', how: <>Run this once in a terminal:<code className="ca-cmd">claude mcp add --transport http querystorm {MCP_URL}</code></>, copyText: { label: 'Copy command', text: `claude mcp add --transport http querystorm ${MCP_URL}` } },
  { name: 'Gemini CLI', how: <>Run this once in a terminal:<code className="ca-cmd">gemini mcp add --transport http querystorm {MCP_URL}</code></>, copyText: { label: 'Copy command', text: `gemini mcp add --transport http querystorm ${MCP_URL}` } },
  { name: 'Windsurf and others', how: <>Most assistants take this JSON in their MCP settings. Windsurf calls the field <code>serverUrl</code>.</>, copyText: { label: 'Copy JSON', text: JSON_CONFIG } },
]

/** Connect an AI assistant: ask about this board now, or give an assistant the simulator for good. */
export function ConnectAI() {
  const open = useApp((s) => s.aiOpen)
  const setOpen = useApp((s) => s.setAiOpen)
  const nodes = useApp((s) => s.nodes.length)
  const ref = useRef<HTMLDialogElement>(null)
  const [tab, setTab] = useState<'ask' | 'connect'>('connect')
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  const ask = (url: string) => window.open(url + encodeURIComponent(boardPrompt()), '_blank', 'noopener')
  return (
    <dialog ref={ref} className="modal-dlg connect-ai" aria-labelledby="ca-title" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) setOpen(false) }}>
      {open && (
        <div className="ca">
          <header className="ca-head">
            <div>
              <h2 id="ca-title">Use Querystorm with your AI</h2>
              <p className="muted">Your assistant writes a design, Querystorm runs it, and you get the numbers, the pros and cons, a flowchart and a live link like this board. Free, no account, no key.</p>
            </div>
            <button className="iconbtn" onClick={() => setOpen(false)} aria-label="Close">✕</button>
          </header>
          <div className="seg ca-tabs" role="tablist" aria-label="How to use it">
            <button role="tab" aria-selected={tab === 'connect'} className={tab === 'connect' ? 'on' : ''} onClick={() => setTab('connect')}>Connect an assistant</button>
            <button role="tab" aria-selected={tab === 'ask'} className={tab === 'ask' ? 'on' : ''} onClick={() => setTab('ask')}>Ask about this board</button>
          </div>

          {tab === 'connect' ? (
            <div role="tabpanel" aria-label="Connect an assistant">
              <div className="ca-url">
                <span className="small muted">MCP server address</span>
                <code>{MCP_URL}</code>
                <button className="btn btn-accent" onClick={() => copy(MCP_URL, 'Address')}>Copy</button>
              </div>
              <ul className="ca-clients">
                {CLIENTS.map((c) => (
                  <li key={c.name}>
                    <b>{c.name}</b>
                    <p className="small">{c.how}</p>
                    <div className="ca-acts">
                      {c.action && <a className="btn small" href={c.action.href} target={c.action.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">{c.action.label}</a>}
                      {c.copyText && <button className="btn small" onClick={() => copy(c.copyText!.text, c.copyText!.label.replace('Copy ', '').replace(/^./, (x) => x.toUpperCase()))}>{c.copyText.label}</button>}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="ca-try">
                <div>
                  <b className="small">Then try</b>
                  <p>“{TRY_PROMPT}”</p>
                </div>
                <button className="btn small" onClick={() => copy(TRY_PROMPT, 'Prompt')}>Copy</button>
              </div>
              <p className="small muted">
                The server's tools: <code>simulate_design</code>, <code>compare_designs</code>, <code>design_language</code>, <code>example_designs</code>.{' '}
                <a href="https://github.com/UsmanQasim/Querystorm/blob/main/docs/AI.md" target="_blank" rel="noreferrer">Full setup guide</a>
              </p>
            </div>
          ) : (
            <div role="tabpanel" aria-label="Ask about this board">
              <p>Open an assistant with this board already in the message: the design as text, its live link, and a request for the pros, the cons and what to change next. Nothing to install.</p>
              {nodes === 0 ? (
                <p className="muted">The board is empty. Add a few parts first.</p>
              ) : (
                <div className="ca-ask">
                  <button className="btn btn-accent" onClick={() => ask('https://claude.ai/new?q=')}>Ask Claude</button>
                  <button className="btn" onClick={() => ask('https://chatgpt.com/?q=')}>Ask ChatGPT</button>
                  <button className="btn" onClick={() => copy(boardPrompt(), 'Message')}>Copy the message</button>
                </div>
              )}
              <p className="small muted">An assistant with Querystorm connected can also run the design and compare it with its own improved version.</p>
            </div>
          )}
        </div>
      )}
      {open && <DialogToast />}
    </dialog>
  )
}
