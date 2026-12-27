import { expect, it } from 'vitest'
import { quietLabels } from './quietLabels'

it('leaves out a label that would overlap an earlier one, keeping the first', () => {
  // Counter at 390 px: "Start" at the left edge and "Handoff" a few pixels later.
  expect(quietLabels([{ left: 0, right: 40, text: true }, { left: 18, right: 78, text: true }])).toEqual([false, true])
})

it('keeps the earlier mark even when the later label reaches further left', () => {
  // A label centred on a tick just after the start begins to the left of "Start".
  expect(quietLabels([{ left: 0, right: 40, text: true }, { left: -10, right: 50, text: true }])).toEqual([false, true])
})

it('lets a mark that yields give way to any other, wherever it comes', () => {
  // "Start" yields: a handoff right after the snap keeps its label, and Start keeps its tick.
  expect(quietLabels([{ left: 0, right: 40, text: true, yields: true }, { left: -10, right: 50, text: true }])).toEqual([true, false])
  // With room for both, nothing is left out.
  expect(quietLabels([{ left: 0, right: 40, text: true, yields: true }, { left: 60, right: 100, text: true }])).toEqual([false, false])
})

it('keeps labels that have room, and checks against every label shown', () => {
  const spans = [
    { left: 0, right: 40, text: true },
    { left: 30, right: 70, text: true }, // too close to Start: left out
    { left: 60, right: 100, text: true }, // clear of Start; the one left out does not count
    { left: 95, right: 120, text: true }, // too close to the one before it
    { left: 200, right: 200, text: false }, // a bare tick never clashes
  ]
  expect(quietLabels(spans)).toEqual([false, true, false, true, false])
})
