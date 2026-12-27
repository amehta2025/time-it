import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { readStroke } from '../../engine'
import { Button } from '../kit'
import {
  advance, append, captureKey, empty, exportCapture, instructions, layout, panelHeight, resume, sequence,
  type Sample, type Session,
} from './session'
import './capture.css'

function load() {
  try {
    return { session: resume(localStorage.getItem(captureKey)), blocked: false }
  } catch {
    return { session: empty, blocked: true }
  }
}

type Finger = { id: number; since: number; points: Sample[]; x: number; y: number; moved: boolean }

export function Capture() {
  const secure = window.isSecureContext
  const coalesced = secure && typeof window.PointerEvent?.prototype.getCoalescedEvents === 'function'
  const [override, setOverride] = useState(false)
  const limited = !coalesced
  const [initial] = useState(load)
  const [session, setSession] = useState(initial.session)
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const [size, setSize] = useState({ width: innerWidth, height: Math.max(1, innerHeight - panelHeight) })
  const page = useRef<SVGSVGElement>(null)
  const finger = useRef<Finger | null>(null)
  const [wet, setWet] = useState<Sample[]>([])
  const { kept, draft } = session
  const count = kept.filter(Boolean).length
  const index = session.retry ?? kept.length
  const prompt = sequence[index]
  const { width, height } = size
  const { screen: project, sample, mark, pen, scale, reach } = layout(width, height, prompt ?? sequence[0])

  useEffect(() => {
    const sheet = page.current
    if (!sheet) return
    const observer = new ResizeObserver(([entry]) => {
      finger.current = null
      setWet([])
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(sheet)
    return () => observer.disconnect()
  }, [])

  function save(next: Session) {
    setSession(next)
    setNotice('')
    if (initial.blocked) return
    try {
      localStorage.setItem(captureKey, JSON.stringify(next))
      setProblem('')
    } catch {
      setProblem('Progress could not be saved. Export before leaving.')
    }
  }

  function cancel() {
    finger.current = null
    setWet([])
  }

  function down(e: PointerEvent<SVGSVGElement>) {
    if (finger.current || !e.isPrimary) return cancel()
    if (height < 110 || (limited && !override) || !prompt || draft || e.button !== 0) return
    const box = e.currentTarget.getBoundingClientRect()
    const at = { x: e.clientX - box.left, y: e.clientY - box.top }
    if (Math.hypot(at.x - pen.x, at.y - pen.y) >= 44 ||
        Math.hypot(at.x - mark.x, at.y - mark.y) < 1.2 * scale ||
        Math.hypot(at.x - mark.x, at.y - mark.y) > reach * scale) {
      setNotice('Start with your finger on the pen.')
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    setNotice('')
    finger.current = { id: e.pointerId, since: e.timeStamp, points: [sample(at, 0)], x: e.clientX, y: e.clientY, moved: false }
    setWet([...finger.current.points])
  }

  function draw(e: PointerEvent<SVGSVGElement>, lifting = false) {
    const stroke = finger.current
    if (!stroke || e.pointerId !== stroke.id) return
    const box = e.currentTarget.getBoundingClientRect()
    const events = lifting ? undefined : e.nativeEvent.getCoalescedEvents?.()
    for (const event of events?.length ? events : [e.nativeEvent]) {
      const at = { x: event.clientX - box.left, y: event.clientY - box.top }
      append(stroke.points, sample(at, (event.timeStamp - stroke.since) / 1000), lifting)
    }
    if (Math.hypot(e.clientX - stroke.x, e.clientY - stroke.y) >= 10) stroke.moved = true
    if (stroke.points.length > 2000) {
      cancel()
      setNotice('Too many samples. Draw a shorter stroke.')
      return
    }
    if (!lifting) return setWet([...stroke.points])
    cancel()
    const raw = { points: stroke.points }
    if (!stroke.moved || !readStroke(raw, { at: prompt.origin, team: prompt.team, attach: 'always', reach })) {
      setNotice('That was a tap. Draw a line from the pen.')
      return
    }
    save({ ...session, draft: {
      ...prompt, author: 'owner-phone', stroke: raw,
      device: { secure, coalesced, userAgent: navigator.userAgent, width: window.screen.width, height: window.screen.height, pixelsPerYard: scale },
    } })
  }

  const ink = draft?.stroke.points ?? wet
  const line = ink.map(([x, y]) => {
    const p = project(prompt.origin.x + x - ink[0][0], prompt.origin.y + y - ink[0][1])
    return p.x + ',' + p.y
  }).join(' ')
  const free = prompt?.label === 'none'
  const defense = prompt?.team === 'defense'
  const warning = initial.blocked ? 'Saved progress is unavailable. Export before leaving.' : problem

  return <main className="capture" style={{ gridTemplateRows: 'minmax(1px, 1fr) ' + panelHeight + 'px' }}>
    <svg ref={page} className="capture-sheet" aria-label="Drawing page"
      onPointerDown={down} onPointerMove={e => draw(e)} onPointerUp={e => draw(e, true)}
      onLostPointerCapture={e => { if (finger.current?.id === e.pointerId) cancel() }}
      onPointerCancel={cancel}>
      {[0, 5, 10, 15, 20, 25].map(y => <g key={y} transform={'translate(' + width / 2 + ' ' + project(0, y).y + ')'}>
        <line x1={-24 * scale} x2={24 * scale} stroke="currentColor" opacity={y === 0 ? 0.48 : 0.18} />
        {y > 0 && <text x={22 * scale} y={-4} textAnchor="end" fill="currentColor">{y}</text>}
      </g>)}
      {prompt && <g fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round">
        {defense ? <path transform={'translate(' + mark.x + ' ' + mark.y + ')'} d="M-6-6L6 6M-6 6L6-6" />
          : <circle cx={mark.x} cy={mark.y} r={scale} />}
        {ink.length ? <polyline points={line} strokeLinejoin="round" /> :
          <g transform={'translate(' + pen.x + ' ' + pen.y + ')'}>
            <circle r="21" strokeDasharray="2 5" strokeWidth="1" />
            <path d="M0 9L-5-1 -3-9 3-9 5-1Z M0 9V0" />
          </g>}
      </g>}
    </svg>
    <section className="capture-panel">
      <div className="capture-count"><span>Drawing practice</span><span>{count} kept</span></div>
      <progress value={kept.length} max={sequence.length} aria-label="Prompts completed" />
      {height < 110 && prompt ? <p role="alert">Turn your phone upright for more drawing space.</p> : limited && !override && prompt ? <>
        <p role="alert">This page can't record every touch sample. Open the https:// address instead.</p>
        <p>If you already use HTTPS, try a different browser. These strokes will not count toward the evaluation.</p>
        <Button look="link" onClick={() => setOverride(true)}>Draw anyway</Button>
      </> : prompt ? <>
        <p>{index + 1} of {sequence.length} &middot; {prompt.team} &middot; {prompt.origin.x < 0 ? 'left' : 'right'} side</p>
        <h1>{free ? defense ? 'Draw a pursuit' : 'Draw freely' : (['in', 'out'].includes(prompt.label) ? 'Draw an ' : 'Draw a ') + prompt.label + ' route'}</h1>
        <p>{prompt.label === 'none' ? defense ? 'Chase a runner toward the starting line.' : 'Make a doodle with a loop or a zigzag.' : instructions[prompt.label]}</p>
        <p role="status">{notice || (draft ? 'Keep this stroke or draw it again.' : 'Start on the dotted pen. Use one finger.')}</p>
        <div className="capture-actions">
          <Button look="link" disabled={!!wet.length} onClick={() => save(advance(session, true))}>Skip</Button>
          <Button look="link" disabled={!draft} onClick={() => save({ ...session, draft: null })}>Redo</Button>
          <Button look="link" disabled={!draft} onClick={() => save(advance(session, false))}>Keep</Button>
        </div>
      </> : <>
        <h1>{count} strokes kept</h1>
        <p>{kept.length - count} skipped. {count < 100 && 'Please finish at least 100 strokes.'}</p>
        {count < kept.length && <Button look="link" onClick={() => save({ ...session, retry: kept.indexOf(null) })}>Draw skipped strokes</Button>}
      </>}
      {warning && <p role="alert">{warning}</p>}
      {(!prompt || warning) && count > 0 && <>
        <p>The file includes your strokes, browser and screen size.</p>
        <Button look="link" onClick={() => exportCapture(kept)}>Export file</Button>
      </>}
    </section>
  </main>
}
