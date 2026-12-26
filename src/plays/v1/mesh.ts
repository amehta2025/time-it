import type { Play } from '../../engine'
import { fourManRush, lineup, passProtection } from './lineup'

export const mesh: Play = {
  version: 1, id: 'mesh', name: 'Mesh',
  players: lineup({
    ...passProtection(),
    QB: {
      job: 'Drop back and throw toward the right corner for Z.',
      why: 'Throw early so Z can run under the ball.',
      actions: [{ do: 'run', backpedal: true, path: [{ x: 0, y: -9.05 }] }],
    },
    H: {
      job: 'Cross to the right just in front of Y.',
      why: 'The defender covering you has to find a way around Y.',
      actions: [{ do: 'run', route: { name: 'drag', depth: 5 },
        path: [{ x: -10.8, y: 3.2 }, { x: -6, y: 4 }, { x: 16, y: 5 }] }],
    },
    Y: {
      job: 'Cross to the left just behind H.',
      why: 'The extra yard keeps you clear of H when your paths cross.',
      actions: [{ do: 'run', route: { name: 'drag', depth: 6 },
        path: [{ x: 5.6, y: 4.4 }, { x: 0.8, y: 5.9 }, { x: -16, y: 6 }] }],
    },
    X: {
      job: 'Run 12 yards, then turn back toward the quarterback.',
      why: 'You give the quarterback a target behind the short defenders.',
      actions: [{ do: 'run', route: { name: 'curl', depth: 12 },
        path: [{ x: -20, y: 12 }, { x: -18.5, y: 9.5 }] }],
    },
    Z: {
      job: 'Run 14 yards, then angle toward the right sideline.',
      why: 'The crossing routes draw attention away from your deep catch.',
      actions: [{ do: 'run', route: { name: 'corner', depth: 14 },
        path: [{ x: 18.5, y: 14 }, { x: 23.8, y: 20.625 }] }],
    },
    RB: {
      job: 'Check for a rusher, then run wide to the right.',
      why: 'You draw a defender away from the crossing routes.',
      actions: [{ do: 'block', for: 0.6 }, { do: 'run', route: { name: 'flat' },
        path: [{ x: 9, y: -5.1 }, { x: 16, y: -1.5 }, { x: 23, y: 2 }] }],
    },
  }, {
    ...fourManRush(),
    LCB: [{ do: 'run', backpedal: true, path: [{ x: -22, y: 11 }] },
      { do: 'follow', target: 'X', offset: { x: -2, y: 5 } }],
    RCB: [{ do: 'run', backpedal: true, path: [{ x: 21, y: 10 }] },
      { do: 'follow', target: 'Z', for: 2.4, offset: { x: 2, y: 10 } },
      { do: 'follow', target: 'Z', offset: { x: -2, y: 1 } }],
    NB: [{ do: 'follow', at: 0.8, target: 'H', offset: { x: -1, y: 5 } }],
    SS: [{ do: 'follow', at: 0.8, target: 'Y', offset: { x: 2, y: 1.85 } }],
    WLB: [{ do: 'guard', area: { x: [-14, 0], y: [9, 14] } }],
    MLB: [{ do: 'follow', at: 0.85, target: 'RB', offset: { x: 1, y: 4 } }],
    FS: [{ do: 'guard', area: { x: [-13, 13], y: [12, 28] } }],
  }),
  ball: { events: [{ type: 'snap', to: 'QB' }, { type: 'throw', to: 'Z', at: 1.5375883180134071 }] },
}
