import { useEffect, useRef, useState } from 'react'
import type { Play } from '../../engine'
import { copyOf, listPlays, removePlay, renamed, type Entry } from '../../library/book'
import { encodeLink, exportFile } from '../../library/transfer'
import { counter } from '../../plays/v1/counter'
import { dagger } from '../../plays/v1/dagger'
import { mesh } from '../../plays/v1/mesh'
import { useStore } from '../../store'
import { Button } from '../kit'
import './playbook.css'

const blank: Play = {
  version: 1, id: 'new', name: 'New play',
  players: [{ id: 'QB', team: 'offense', label: 'QB', role: 'QB', start: { x: 0, y: -5 }, actions: null }],
}

function download(entry: Entry) {
  const result = entry.play ? exportFile(entry.play) : null
  if (result && !result.ok) throw new Error(result.problems.join(' '))
  const file = result?.value ?? new File([entry.json], 'damaged-play.json', { type: 'application/json' })
  const anchor = document.createElement('a')
  anchor.download = file.name
  anchor.href = URL.createObjectURL(file)
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(anchor.href), 30000)
}

function Share({ play }: { play: Play }) {
  const [notice, setNotice] = useState('')
  const [link, setLink] = useState('')
  async function send() {
    const result = await encodeLink(play, location.href)
    if (!result.ok) return setNotice(result.problems.join(' '))
    try {
      if (navigator.share) await navigator.share({ title: play.name, url: result.value })
      else {
        await navigator.clipboard.writeText(result.value)
        setNotice('Link copied.')
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setLink(result.value)
    }
  }
  return <>
    <Button onClick={send}>Share link</Button>
    {notice && <p role="status">{notice}</p>}
    {link && <input readOnly aria-label="Copy link" onFocus={e => e.target.select()} value={link} />}
  </>
}

type Props = {
  active?: string
  close: () => void
  restore: (entry?: Entry) => void
}

export function Playbook({ active, close, restore }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [entries, setEntries] = useState<Entry[]>()
  const [selected, select] = useState<Entry>()
  const [panel, setPanel] = useState<'list' | 'new' | 'rename' | 'delete'>('list')
  const [previousName, setPreviousName] = useState<string>()
  const [problem, setProblem] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const node = dialog.current!
    node.showModal()
    async function load() {
      try {
        const items = await listPlays(localStorage, controller.signal)
        if (!controller.signal.aborted) setEntries(items)
      } catch {
        setProblem('Saved plays could not be read on this device.')
      }
    }
    void load()
    return () => { controller.abort(); node.close() }
  }, [])

  function choose(entry?: Entry) {
    setPreviousName(undefined)
    select(entry)
    setProblem('')
    setPanel('list')
  }

  function attempt(action: () => void) {
    try {
      action()
    } catch (error) {
      setProblem(error instanceof Error && !(error instanceof DOMException)
        ? error.message : 'Could not update the playbook. Check browser storage.')
    }
  }

  function start(play: Play, duplicate = false) {
    attempt(() => {
      const store = useStore.getState()
      store.open(copyOf(play, duplicate))
      store.draw()
      close()
    })
  }

  function open(entry: Entry, draw: boolean) {
    attempt(() => {
      if (entry.key !== active) restore(entry)
      const store = useStore.getState()
      if (draw) store.draw()
      else store.watch()
      close()
    })
  }

  function remove(entry: Entry) {
    attempt(() => {
      removePlay(localStorage, entry)
      if (active === entry.key) restore()
      setEntries(entries?.filter(item => item !== entry))
      choose()
    })
  }

  function rename(entry: Entry, name: string) {
    attempt(() => {
      const next = renamed(localStorage, entry, name)
      if (active === entry.key) restore(next)
      setEntries([next, ...(entries ?? []).filter(item => item !== entry)])
      choose(next)
      if (!previousName) setPreviousName(entry.play?.name)
    })
  }

  const pending = panel === 'delete'
  const name = selected?.play?.name ?? 'Damaged play'
  return <dialog className="book" aria-label="Playbook" ref={dialog} onCancel={close}>
    <div className="book-page">
      <header>
        <h1>Playbook</h1>
        <Button look="link" onClick={close}>Back</Button>
      </header>
      <div className="book-index">
        {entries?.length ? <div className="book-count">Saved here &middot; {entries.length - Number(pending)}</div> : null}
        {entries?.map((entry, i) => pending && selected === entry ? null :
          <Button key={entry.key} className="book-row" aria-pressed={entry === selected}
            onClick={() => choose(entry === selected ? undefined : entry)}>
            <span aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
            <span>{entry.play?.name ?? 'Damaged play'}
              <small>{entry.key === active && 'Open / '}{entry.play
                ? entry.play.players.length + (entry.play.players.length === 1 ? ' player' : ' players')
                : 'Tap to see problems'}</small>
            </span>
            <span aria-hidden="true">{entry === selected ? '-' : '+'}</span>
          </Button>)}
        {entries?.length === 0 && <div className="book-empty">
          <svg viewBox="0 0 240 150" aria-hidden="true">
            <path d="M34 117L34 30 98 31m-9-8 10 8-10 7M88 118Q87 61 159 61l42 1m-10-9 11 9-10 8M174 116l0-17-45-54m-1 12 0-13 12 3" />
            <path d="M25 126q12-9 17 2t-10 11q-12-1-7-13M80 126q11-8 16 2t-11 11q-12-3-5-13M167 125q15-7 16 5t-11 9q-11-3-5-14M52 68l13 13m-1-14L51 81M158 16l13 13m0-14-13 14"/>
          </svg>
          <h2>No plays saved yet</h2>
          <p>Start with a play or an empty page.<br />Your edits are saved here.</p>
        </div>}
        {!entries && !problem && <p>Reading plays...</p>}
      </div>
      <footer>
        {problem && <p role="alert">{problem}</p>}
        {panel === 'new' ? <>
          <h2>Start with</h2>
          <div className="book-grid">
            {[dagger, mesh, counter, blank].map(play =>
              <Button key={play.id} onClick={() => start(play)}>{play === blank ? 'Empty page' : play.name}</Button>)}
          </div>
          <Button look="link" onClick={() => choose()}>Cancel</Button>
        </> : selected ? pending ? <>
          <p role="status">{name} deleted. Keep it or finish deleting?</p>
          <Button look="link" onClick={() => choose(selected)}>Undo</Button>
          <Button look="link" onClick={() => remove(selected)}>Confirm delete</Button>
        </> : panel === 'rename' ?
          <form onSubmit={event => {
            event.preventDefault()
            rename(selected, String(new FormData(event.currentTarget).get('name')))
          }}>
            <label>Play name<input name="name" autoFocus required maxLength={60} defaultValue={name} /></label>
            <Button type="submit" look="link">Save name</Button>
            <Button look="link" onClick={() => choose(selected)}>Cancel</Button>
          </form> :
          <>
            <h2>{name}</h2>
            {previousName && <Button look="link" onClick={() => rename(selected, previousName)}>Undo rename</Button>}
            {selected.problems.map((message, i) => <p key={i}>{message}</p>)}
            <div className="book-grid">
              {selected.play && <>
                <Button look="link" onClick={() => open(selected, false)}>Watch</Button>
                <Button look="link" onClick={() => open(selected, true)}>Draw</Button>
                <Button onClick={() => start(selected.play!, true)}>Duplicate</Button>
                {!selected.protected && <Button onClick={() => { setPreviousName(undefined); setPanel('rename') }}>Rename</Button>}
              </>}
              <Button onClick={() => attempt(() => download(selected))}>Export file</Button>
              {selected.play && <Share key={selected.key} play={selected.play} />}
            </div>
            <Button onClick={() => setPanel('delete')}>Delete</Button>
          </> : <Button look="link" className="book-add" onClick={() => setPanel('new')}>+ New play</Button>}
      </footer>
    </div>
  </dialog>
}
