import type { Change } from '../sim/diff'

const SIGN: Record<Change['sign'], { cls: string; ch: string; sr: string }> = {
  '+': { cls: 'sg-add', ch: '+', sr: 'Added' },
  '-': { cls: 'sg-del', ch: '−', sr: 'Removed' },
  '~': { cls: 'sg-chg', ch: '~', sr: 'Changed' },
  '!': { cls: 'sg-brk', ch: '!', sr: 'Broken' },
}

/** A short "what changed" list: added, removed, changed, and broken on purpose. */
export function Changes({ title, items }: { title: string; items: Change[] }) {
  if (!items.length) return null
  return (
    <div className="changes">
      <b>{title}</b>
      <ul>
        {items.map((c, i) => (
          <li key={`${i}-${c.text}`}>
            <span className={`sg ${SIGN[c.sign].cls}`} aria-hidden>{SIGN[c.sign].ch}</span>
            <span><span className="sr-only">{SIGN[c.sign].sr}: </span>{c.text}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
