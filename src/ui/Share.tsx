import { useEffect, useRef, useState } from 'react'
import type { Play } from '../engine'
import { sharePlay, type Shared } from '../library/share'
import { Button } from './kit'

/**
 * The address a shared link starts from: the app's own origin and path, and nothing else. Whatever else is in the
 * address bar (a query, a fragment) may be private to whoever opened the app, so it never travels with a play. An
 * origin never carries a user name or password.
 */
const shareBase = () => window.location.origin + window.location.pathname

/**
 * Shares `play` as a link (spec §9): the system share sheet where there is one, otherwise the link is copied and the
 * button says so. A play too large for a link is saved as a file, with the reason in one plain sentence. Nothing is
 * shared until the button is pressed.
 *
 * What it says, and a link shown to copy by hand, belong to the play they were made for: once another play is showing,
 * or this one has changed, they are gone, and an answer that comes back late for an earlier play is dropped.
 */
export function Share({ play, label = 'Share', className }: { play: Play; label?: string; className?: string }) {
  const [said, setSaid] = useState<{ for: Play; shared: Shared } | null>(null)
  const [busy, setBusy] = useState(false)
  const now = useRef(play)
  useEffect(() => {
    now.current = play
  }, [play])
  const send = async () => {
    const from = play
    setBusy(true)
    try {
      const shared = await sharePlay(from, shareBase())
      if (now.current === from) setSaid({ for: from, shared })
    } finally {
      setBusy(false)
    }
  }
  const shown = said?.for === play ? said.shared : null
  return (
    <div className={className ? `share ${className}` : 'share'}>
      <Button look="link" onClick={send} disabled={busy}>{label}</Button>
      <p className="share-said" role="status">{shown?.message ?? ''}</p>
      {shown?.how === 'shown' && (
        <input className="kit-field share-link" readOnly aria-label="Link to the play" value={shown.link} onFocus={(e) => e.target.select()} />
      )}
    </div>
  )
}
