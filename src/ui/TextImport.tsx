import { useEffect, useRef, useState } from 'react'
import { openDesignText } from '../aiBoard'
import { useApp } from '../store'

const MCP_URL = 'https://querystorm.vercel.app/api/mcp'

const EXAMPLE = `title: Photo sharing
users: client "People scrolling" @nyc users=400k rpm=2 reads=95% kb=300
api: app "Feed API" autoscale=4..40
redis: cache hit=90%
db: postgres size=XL multiaz
users -> cdn -> lb -> api
api -> redis [reads] -> db
api -> db [writes]`

/** Paste Querystorm text (for example from an AI assistant) and open it on the board. */
export function TextImport({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState('')
  const [notes, setNotes] = useState<string[]>([])
  useEffect(() => {
    const d = dlg.current
    if (!d) return
    if (open && !d.open) d.showModal()
    else if (!open && d.open) d.close()
  }, [open])
  useEffect(() => {
    const d = dlg.current
    if (!d) return
    d.addEventListener('close', onClose)
    return () => d.removeEventListener('close', onClose)
  }, [onClose])
  return (
    <dialog ref={dlg} className="modal text-import" aria-labelledby="ti-title">
      <div className="modal-head">
        <h2 id="ti-title">Open design text</h2>
        <button className="iconbtn" onClick={() => dlg.current?.close()} aria-label="Close">✕</button>
      </div>
      <p className="small muted">
        Paste a design written in Querystorm text, for example by ChatGPT, Claude or Cursor. One line is enough: <code>users -&gt; lb -&gt; api -&gt; redis -&gt; postgres</code>.{' '}
        <a href="https://github.com/UsmanQasim/Querystorm/blob/main/docs/AI.md" target="_blank" rel="noreferrer">How the format works</a>
      </p>
      <textarea className="ti-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLE} rows={11} spellCheck={false} aria-label="Design text" />
      {notes.length > 0 && (
        <ul className="ti-notes small" role="status">
          {notes.slice(0, 6).map((n) => <li key={n}>{n}</li>)}
        </ul>
      )}
      <div className="btnrow">
        <button
          className="btn btn-accent"
          disabled={!text.trim()}
          onClick={() => {
            const w = openDesignText(text)
            setNotes(w)
            if (!w.length || !w[0].startsWith('Nothing')) dlg.current?.close()
          }}
        >Open on the board</button>
        <button className="btn" onClick={() => setText(EXAMPLE)}>Try the example</button>
      </div>
      <section className="ti-connect" aria-labelledby="ti-connect-title">
        <h3 id="ti-connect-title">Let your AI assistant run simulations itself</h3>
        <p className="small muted">
          Add Querystorm as an MCP server in Claude, ChatGPT, Cursor, VS Code or Windsurf. It is free and needs no key. The assistant can then simulate and compare designs and send you live links like this board, with the pros and cons.
        </p>
        <div className="ti-url">
          <code>{MCP_URL}</code>
          <button
            className="btn"
            onClick={() => {
              void navigator.clipboard?.writeText(MCP_URL).then(
                () => useApp.getState().showToast('MCP server address copied'),
                () => useApp.getState().showToast('Copy failed; select the address instead'),
              )
            }}
          >Copy</button>
        </div>
        <p className="small muted">
          <a href="https://github.com/UsmanQasim/Querystorm/blob/main/docs/AI.md#connect-it" target="_blank" rel="noreferrer">Setup for each assistant</a>
          {' · '}
          <a href="/llms-full.txt" target="_blank" rel="noreferrer">Guide for AI assistants</a>
        </p>
      </section>
    </dialog>
  )
}
