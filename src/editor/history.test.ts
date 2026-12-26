import { describe, expect, it } from 'vitest'
import type { Play } from '../engine'
import { commit, EditError, historyOf, MOST_STEPS, movePlayer, redo, redoLabel, renamePlay, undo, undoLabel } from '.'

const start: Play = Object.freeze({
  version: 1, id: 'h', name: 'History',
  players: [{ id: 'X', team: 'offense', label: 'X', role: 'WR', start: { x: -10, y: -1 }, actions: [] }],
}) as Play

describe('history', () => {
  it('undo then redo returns the identical play, and redo then undo too', () => {
    const moved = movePlayer(start, 'X', { x: -8, y: -1 })
    const h = commit(historyOf(start), moved, 'Move X')
    expect(undo(h).present).toBe(start)
    expect(redo(undo(h)).present).toBe(moved)
    const two = commit(h, renamePlay(moved, 'Renamed'), 'Rename play')
    const back = undo(undo(two))
    expect(redo(undo(redo(back))).present).toBe(redo(back).present)
    expect(redo(redo(back)).present).toBe(two.present)
  })

  it('labels the edit each step would undo or redo', () => {
    const h = commit(historyOf(start), movePlayer(start, 'X', { x: -8, y: -1 }), 'Move X')
    expect(undoLabel(h)).toBe('Move X')
    expect(redoLabel(h)).toBeNull()
    expect(undoLabel(undo(h))).toBeNull()
    expect(redoLabel(undo(h))).toBe('Move X')
  })

  it('a gesture is one step: drafts while the finger moves, one commit on release', () => {
    let draft = start
    for (let x = -10; x <= 0; x += 0.5) draft = movePlayer(draft, 'X', { x, y: -1 })
    const h = commit(historyOf(start), draft, 'Move X')
    expect(h.past).toHaveLength(1)
    expect(undo(h).present).toBe(start)
  })

  it('a new edit clears what was undone', () => {
    const h = undo(commit(historyOf(start), movePlayer(start, 'X', { x: -8, y: -1 }), 'Move X'))
    const next = commit(h, renamePlay(start, 'Other'), 'Rename play')
    expect(next.future).toEqual([])
    expect(redo(next)).toBe(next)
  })

  it('keeps at most 100 steps, dropping the oldest', () => {
    let h = historyOf(start)
    const plays: Play[] = [start]
    for (let i = 1; i <= 150; i++) {
      const next = renamePlay(h.present, `Edit ${i}`)
      plays.push(next)
      h = commit(h, next, `Edit ${i}`)
    }
    expect(h.past).toHaveLength(MOST_STEPS)
    for (let i = 0; i < 200; i++) h = undo(h)
    expect(h.present).toBe(plays[50])
    expect(h.future).toHaveLength(MOST_STEPS)
    for (let i = 0; i < 200; i++) h = redo(h)
    expect(h.present).toBe(plays[150])
  })

  it('changes nothing for an edit that changed nothing, or with nothing to undo or redo', () => {
    const h = historyOf(start)
    expect(commit(h, renamePlay(start, 'History'), 'Rename play')).toBe(h)
    expect(undo(h)).toBe(h)
    expect(redo(h)).toBe(h)
  })

  it('never takes in a broken play', () => {
    const broken = { ...start, players: [] } as Play
    expect(() => commit(historyOf(start), broken, 'Break')).toThrow(EditError)
  })

  it('never changes a history it is given', () => {
    const h = Object.freeze(commit(historyOf(start), movePlayer(start, 'X', { x: -8, y: -1 }), 'Move X'))
    Object.freeze(h.past)
    Object.freeze(h.future)
    const copy = { past: [...h.past], present: h.present, future: [...h.future] }
    redo(undo(h))
    commit(h, renamePlay(h.present, 'New'), 'Rename play')
    expect(h).toEqual(copy)
  })
})
