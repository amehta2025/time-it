import type { Play } from '../../engine'
import { fourManRush, lineup, passProtection } from './lineup'

export const dagger: Play = {
  version: 1, id: 'dagger', name: 'Dagger',
  players: lineup({
    ...passProtection(),
    QB: {
      job: 'Drop back and throw to X just before he cuts inside.',
      why: 'The ball needs time to reach the space behind the short defenders.',
      actions: [{ do: 'run', backpedal: true, path: [{ x: 0, y: -9.05 }] }],
    },
    X: {
      job: 'Run 15 yards, then cut inside.',
      why: 'H draws the deep defender away from your path.',
      actions: [{ do: 'run', route: { name: 'in', depth: 15 },
        path: [{ x: -20, y: 15 }, { x: -3, y: 15.3 }] }],
    },
    H: {
      job: 'Sprint straight up the field.',
      why: 'You draw the deep defender away from X.',
      actions: [{ do: 'run', route: { name: 'go' }, path: [{ x: -12, y: 34 }] }],
    },
    Y: {
      job: 'Cross to the left about five yards downfield.',
      why: 'The short defenders have to choose between you and X behind them.',
      actions: [{ do: 'run', route: { name: 'drag', depth: 5 },
        path: [{ x: 5.6, y: 3.4 }, { x: 0.8, y: 4.4 }, { x: -18, y: 5 }] }],
    },
    Z: {
      job: 'Run straight down the right side.',
      why: 'You keep the far defender away from the middle.',
      actions: [{ do: 'run', route: { name: 'go' }, path: [{ x: 18.5, y: 34 }] }],
    },
    RB: {
      job: 'Watch for a rusher for one second, then run wide right.',
      why: 'You protect the quarterback first and give him a short pass option.',
      actions: [{ do: 'block', for: 1 }, { do: 'run', route: { name: 'flat' },
        path: [{ x: 9, y: -5.1 }, { x: 16, y: -1.5 }, { x: 23, y: 2 }] }],
    },
  }, {
    ...fourManRush(),
    // The deep thirds are uneven on purpose so H's seam falls in the free safety's zone.
    LCB: [{ do: 'guard', area: { x: [-26.67, -13], y: [12, 30] } }],
    FS: [{ do: 'guard', area: { x: [-13, 9], y: [12, 30] }, for: 4 }, { do: 'follow', target: 'X', offset: { x: 2, y: 3 } }],
    RCB: [{ do: 'guard', area: { x: [9, 26.67], y: [12, 30] }, for: 1.8 }, { do: 'follow', target: 'Z', offset: { x: 2.5, y: 3 } }],
    NB: [{ do: 'guard', area: { x: [-26.67, -9], y: [3, 12] }, for: 3.5 }, { do: 'follow', target: 'Y', offset: { x: -1, y: 2.5 } }],
    WLB: [{ do: 'guard', area: { x: [-9, 0], y: [3, 12] } }],
    MLB: [{ do: 'guard', area: { x: [0, 9], y: [3, 12] } }],
    SS: [{ do: 'guard', area: { x: [9, 26.67], y: [0, 12] }, for: 3 }, { do: 'follow', target: 'RB', offset: { x: -1, y: 3 } }],
  }),
  ball: { events: [{ type: 'snap', to: 'QB' }, { type: 'throw', to: 'X', at: 2.2904721820641116 }] },
}
