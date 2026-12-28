import type { Play } from '../engine'
import { encodeLink, exportFile } from './transfer'

/**
 * How a play was shared, and what to tell the user, in one plain sentence:
 * - `shared`: the system share sheet took the link. It says what happened next, so there is nothing to tell.
 * - `cancelled`: the user closed the share sheet. Nothing happened, and nothing needs saying.
 * - `copied`: there is no share sheet, so the link was copied: "Link copied."
 * - `shown`: neither the share sheet nor copying worked; `link` is there for the user to copy by hand.
 * - `file`: the play could not go in a link (too large), so it was saved as a file instead, with T14's message.
 * - `failed`: not even a file could be made.
 */
export type Shared =
  | { how: 'shared' | 'cancelled'; message: '' }
  | { how: 'copied' | 'file' | 'failed'; message: string }
  | { how: 'shown'; message: string; link: string }

/** What `sharePlay` needs from the browser, so a test can stand in for it. */
export interface Sharing {
  share?: (data: ShareData) => Promise<void>
  copy?: (text: string) => Promise<void>
  save: (file: File) => void
}

/** Saves `file` to the device as a download. */
export function saveFile(file: File) {
  const anchor = document.createElement('a')
  anchor.download = file.name
  anchor.href = URL.createObjectURL(file)
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(anchor.href), 30000)
}

/** The browser's own share sheet, clipboard and downloads. */
export function browserSharing(): Sharing {
  return {
    share: typeof navigator.share === 'function' ? (data) => navigator.share(data) : undefined,
    copy: navigator.clipboard?.writeText ? (text) => navigator.clipboard.writeText(text) : undefined,
    save: saveFile,
  }
}

/**
 * Shares `play` as a link made from `base` (spec §9): through the system share sheet where there is one, otherwise by
 * copying it. A play that cannot go in a link is saved as a file, and the message says why, plainly. The link encoding
 * is T14's `encodeLink`, unchanged.
 */
export async function sharePlay(play: Play, base: string, sharing: Sharing = browserSharing()): Promise<Shared> {
  const link = await encodeLink(play, base)
  if (!link.ok) {
    const file = exportFile(play)
    if (!file.ok) return { how: 'failed', message: file.problems.join(' ') }
    sharing.save(file.value)
    return { how: 'file', message: link.problems.join(' ') }
  }
  if (sharing.share) {
    try {
      await sharing.share({ title: play.name, url: link.value })
      return { how: 'shared', message: '' }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return { how: 'cancelled', message: '' }
      // The share sheet would not take it (no user gesture, say): copy instead.
    }
  }
  if (sharing.copy) {
    try {
      await sharing.copy(link.value)
      return { how: 'copied', message: 'Link copied.' }
    } catch {
      // Copying was refused: show the link to copy by hand.
    }
  }
  return { how: 'shown', message: 'Copy this link to share the play.', link: link.value }
}
