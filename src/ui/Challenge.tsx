import { useState } from 'react'
import { allChallenges, findChallenge } from '../sim/scenarios'
import { fmtMoney, fmtMs, fmtPct } from '../format'
import { useApp, useSim, type PassRecord } from '../store'
import { Dialog } from './Bank'
import { Stars } from './Stars'
import { getLayout } from '../layout'

/** The next problem worth doing: the first unsolved one after this, wrapping round. */
export function nextChallengeId(id: string, passed: Record<string, PassRecord>) {
  const all = allChallenges()
  const i = all.findIndex((c) => c.id === id)
  for (let k = 1; k <= all.length; k++) {
    const c = all[(i + k) % all.length]
    if (!passed[c.id] && c.id !== id) return c.id
  }
  return all[(i + 1) % all.length]?.id ?? null
}

type Tone = 'idle' | 'ok' | 'bad'

/** Live mission card over the board while a challenge is open. */
export function MissionHud() {
  const challengeId = useApp((s) => s.challengeId)
  const guide = useApp((s) => s.guide)
  const nodes = useApp((s) => s.nodes)
  const edges = useApp((s) => s.edges)
  const passed = useApp((s) => s.passed)
  const grading = useApp((s) => s.grading)
  const checkDesign = useApp((s) => s.checkDesign)
  const res = useSim((s) => s.result)
  // on phones the board is small, so the card starts folded into a pill
  const [small, setSmall] = useState(() => getLayout() === 'narrow')
  const ch = findChallenge(challengeId)
  if (!ch || guide) return null
  const T = res?.totals
  const live = !!T && T.offered > 0
  const t = ch.targets
  const meters: { k: string; now: string; target: string; tone: Tone; fill: number }[] = [
    {
      k: 'p99', target: `≤ ${t.p99} ms`,
      now: live && T.availability > 0 ? fmtMs(T.p99) : '—',
      tone: !live ? 'idle' : T.availability > 0 && T.p99 <= t.p99 ? 'ok' : 'bad',
      fill: live ? Math.min(1, T.p99 / t.p99) : 0,
    },
    {
      k: 'Success', target: `≥ ${fmtPct(t.availability, 2)}`,
      now: live ? fmtPct(T.availability, 2) : '—',
      tone: !live ? 'idle' : T.availability >= t.availability ? 'ok' : 'bad',
      fill: live ? T.availability : 0,
    },
    {
      k: 'Cost', target: `≤ ${fmtMoney(t.budget)}/mo`,
      now: live ? fmtMoney(T.monthlyCost) : '—',
      tone: !live ? 'idle' : T.monthlyCost <= t.budget ? 'ok' : 'bad',
      fill: live ? Math.min(1, T.monthlyCost / t.budget) : 0,
    },
  ]
  const checks = ch.checks.map((c) => c.test({ nodes, edges }))
  const okChecks = checks.filter(Boolean).length
  const best = passed[ch.id]?.stars ?? (passed[ch.id] ? 1 : 0)
  if (small) {
    return (
      <button type="button" className="mission mission-pill" onClick={() => setSmall(false)} aria-label={`Show the challenge targets for ${ch.title}`}>
        {meters.map((m) => <i key={m.k} className={`dot ${m.tone}`} aria-hidden />)}
        <b>{ch.title}</b>
      </button>
    )
  }
  return (
    <section className="mission" aria-label={`Challenge: ${ch.title}`}>
      <header className="mission-head">
        <span className={`diff d-${ch.difficulty}`}>{ch.difficulty}</span>
        <b className="mission-title">{ch.title}</b>
        <Stars n={best} size="sm" />
        <button type="button" className="iconbtn mission-min" onClick={() => setSmall(true)} aria-label="Make the challenge card smaller" title="Make smaller">–</button>
      </header>
      <ul className="mission-meters">
        {meters.map((m) => (
          <li key={m.k} className={m.tone}>
            <span className="mm-k">{m.k}</span>
            <b className="mm-now">{m.now}</b>
            <span className="mm-t">{m.target}</span>
            <span className="mm-bar" aria-hidden><span style={{ width: `${Math.round(m.fill * 100)}%` }} /></span>
          </li>
        ))}
      </ul>
      <div className="mission-foot">
        <span className={`mission-checks ${checks.length && okChecks === checks.length ? 'ok' : ''}`}>
          {checks.length ? `${okChecks}/${checks.length} design checks` : 'No design checks'}
        </span>
        <button type="button" className="btn small btn-accent" onClick={checkDesign} disabled={grading}>{grading ? 'Checking…' : 'Check my design'}</button>
      </div>
    </section>
  )
}

/** The result of "Check my design": stars, stress rounds, the reference, trade-offs. */
export function GradeDialog() {
  const grade = useApp((s) => s.grade)
  const close = useApp((s) => s.closeGrade)
  const challengeId = useApp((s) => s.challengeId)
  const passed = useApp((s) => s.passed)
  const startChallenge = useApp((s) => s.startChallenge)
  const startGuide = useApp((s) => s.startGuide)
  const setSubmitOpen = useApp((s) => s.setSubmitOpen)
  const ch = findChallenge(challengeId)
  if (!grade || !ch) return <Dialog open={false} onClose={close} label="Your result">{null}</Dialog>
  const next = nextChallengeId(ch.id, passed)
  const nextCh = findChallenge(next)
  const ratio = grade.costRatio
  const costLine = ratio === null ? null
    : Math.abs(ratio - 1) < 0.03 ? 'About the same monthly cost as the reference answer.'
      : ratio < 1 ? `${Math.round((1 - ratio) * 100)}% cheaper than the reference answer.`
        : `${Math.round((ratio - 1) * 100)}% more expensive than the reference answer.`
  return (
    <Dialog open onClose={close} label={`Your result: ${ch.title}`} wide>
      <div className="grade">
        <header className={`grade-head s${grade.stars}`}>
          <Stars n={grade.stars} size="lg" pop />
          <div>
            <h2>{grade.stars ? 'Challenge solved' : 'Not solved yet'}<span className="grade-score">{grade.score}<small>/100</small></span></h2>
            <p>{grade.headline}</p>
          </div>
          <button className="iconbtn grade-x" onClick={close} aria-label="Close">✕</button>
        </header>

        <ol className="grade-rounds">
          {grade.rounds.map((r, i) => (
            <li key={r.id} className={r.ok ? 'ok' : 'miss'} style={{ animationDelay: `${0.1 + i * 0.12}s` }}>
              <span className="gr-icon" aria-hidden>{r.ok ? '★' : '✗'}</span>
              <div>
                <b>{r.title}</b>
                <span className="small muted">{r.test}</span>
              </div>
              <span className="gr-result">{r.result}</span>
            </li>
          ))}
        </ol>

        <div className="grade-cols">
          <section>
            <h3>Your design against the reference</h3>
            <table className="tbl grade-tbl">
              <thead><tr><th>Target</th><th></th><th>Yours</th><th>Reference</th></tr></thead>
              <tbody>
                {grade.rows.map((r) => (
                  <tr key={r.k}>
                    <td>{r.k}</td>
                    <td className="muted">{r.target}</td>
                    <td className={r.ok ? 'ok' : 'bad'}>{r.ok ? '✓' : '✗'} {r.yours}</td>
                    <td className="muted">{r.reference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="small muted">
              {costLine ? `${costLine} ` : ''}The reference answer earns <Stars n={grade.referenceStars} size="sm" />.
              {grade.stars > grade.referenceStars ? ' Yours beats it.' : ''}
            </p>
            {grade.checks.length > 0 && (
              <>
                <h3>Design checks</h3>
                <ul className="checks">
                  {grade.checks.map((c) => (
                    <li key={c.label} className={c.ok ? 'ok' : 'bad'} title={c.why}><span>{c.ok ? '✓' : '✗'}</span><div><b>{c.label}</b><em>{c.why}</em></div></li>
                  ))}
                </ul>
              </>
            )}
          </section>
          <section>
            <h3>Trade-offs you are making</h3>
            <ul className="tradeoffs">
              {grade.pros.slice(0, 5).map((p) => <li key={p} className="pro"><span aria-hidden>+</span>{p}</li>)}
              {grade.cons.slice(0, 5).map((c) => <li key={c} className="con"><span aria-hidden>−</span>{c}</li>)}
            </ul>
          </section>
        </div>

        <div className="btnrow grade-actions">
          {nextCh && <button className={`btn ${grade.stars ? 'btn-accent' : ''}`} onClick={() => { close(); startChallenge(nextCh.id) }}>Next challenge: {nextCh.title}</button>}
          <button className={`btn ${grade.stars ? '' : 'btn-accent'}`} onClick={close}>{grade.stars === 3 ? 'Back to the board' : 'Keep improving'}</button>
          <button className="btn" onClick={() => { close(); startGuide(ch.id) }}>Watch the solution</button>
          <button className="btn" onClick={() => { close(); setSubmitOpen(true) }}>Share the result</button>
        </div>
      </div>
    </Dialog>
  )
}
