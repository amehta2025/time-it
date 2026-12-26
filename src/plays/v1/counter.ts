import type { Play } from '../../engine'
import { lineup } from './lineup'

export const counter: Play = {
  version: 1, id: 'counter', name: 'Counter',
  players: lineup({
    QB: {
      job: 'Hand the ball to the running back as he steps left.',
      why: 'The defense may think the run is going left.',
      actions: [{ do: 'run', path: [{ x: 1.05, y: -6.8 }] }],
    },
    RB: {
      job: 'Step left, take the ball and follow the left tackle through the gap on the right.',
      why: 'The first step gives your blockers time to cross in front of you.',
      actions: [{ do: 'run', path: [{ x: 2.4, y: -6.5 }] },
        { do: 'run', at: 1.06, path: [{ x: 3.7, y: 0 }, { x: 9, y: 15 }] }],
    },
    LG: {
      job: 'Run behind the line and keep the rightmost rusher outside.',
      why: 'The runner needs a clear path just inside your block.',
      actions: [{ do: 'run', path: [{ x: 0.1, y: -2.5 }, { x: 5.1, y: -2.1 }] },
        { do: 'block', target: 'RE' }],
    },
    LT: {
      job: 'Follow the left guard, turn upfield and block the linebacker on the right.',
      why: 'You clear the way for the runner coming up behind you.',
      actions: [{ do: 'run', path: [{ x: -1.6, y: -2.72 }, { x: 0.55, y: -1.95 }, { x: 1.7, y: -0.47 }] },
        { do: 'block', target: 'MLB' }],
    },
    C: {
      job: 'Snap the ball and move left to block the outside rusher.',
      why: 'You cover the space the two blockers leave behind.',
      actions: [{ do: 'run', path: [{ x: -0.8, y: -0.2 }, { x: -3.78, y: -1.35 }] },
        { do: 'block', target: 'LE' }],
    },
    RG: {
      job: 'Move left and block the defender next to the center.',
      why: 'You keep him from following the runner across the line.',
      actions: [{ do: 'run', at: 0.07, path: [{ x: 0.45, y: -0.76 }, { x: -2.28, y: -0.85 }] },
        { do: 'block', target: 'LDT' }],
    },
    RT: {
      job: 'Move across to the left and block the inside rusher.',
      why: 'The left tackle needs room to turn upfield on your right.',
      actions: [{ do: 'run', path: [{ x: -0.06, y: -0.16 }, { x: -0.4, y: -0.9 }] },
        { do: 'block', target: 'RDT' }],
    },
    Y: {
      job: 'Run around the end and block the defender coming from the left.',
      why: 'You keep him from reaching the runner beyond the line.',
      actions: [{ do: 'run', path: [{ x: 7.85, y: 1.95 }, { x: 6.65, y: 3 }, { x: 3.45, y: 4.15 }] },
        { do: 'block', target: 'WLB' }],
    },
    X: {
      job: 'Run upfield and block the defender on the left.',
      why: 'You keep him on the far side of the play.',
      actions: [{ do: 'block', target: 'LCB' }],
    },
    H: {
      job: 'Block the defender lined up across from you.',
      why: 'He has to get past you to chase the runner.',
      actions: [{ do: 'block', target: 'NB' }],
    },
    Z: {
      job: 'Block the defender on the right.',
      why: 'The runner may need room near the sideline.',
      actions: [{ do: 'block', target: 'RCB' }],
    },
  }, {
    LE: [{ do: 'run', at: 0.3, path: [{ x: -5.31, y: -2.61 }] },
      { do: 'follow', target: 'RB', offset: { x: 0, y: -2 } }],
    LDT: [{ do: 'run', at: 0.33, path: [{ x: -2.25, y: 1.04 }, { x: -3.45, y: 0.72 }] }],
    RDT: [{ do: 'run', at: 0.32, path: [{ x: 1, y: 0.86 }, { x: -1.29, y: 0.78 }] }],
    RE: [{ do: 'run', at: 0.25, path: [{ x: 7.6, y: 0.25 }, { x: 7, y: -1.35 }] }],
    WLB: [{ do: 'run', at: 0.35, speed: 4.15, path: [{ x: 1.8, y: 2.88 }] }],
    MLB: [{ do: 'run', at: 0.35, speed: 3, path: [{ x: 2.55, y: 1.45 }] }],
    NB: [{ do: 'follow', target: 'H' }],
    // Take an angle ahead of the runner, then close from opposite sides.
    SS: [{ do: 'run', at: 0.25, path: [{ x: 9, y: 5.5 }] },
      { do: 'follow', target: 'RB', at: 1.3, for: 3.35, offset: { x: 6, y: 10.5 } },
      { do: 'follow', target: 'RB', offset: { x: 2, y: 1 } }],
    LCB: [{ do: 'follow', target: 'X' }],
    RCB: [{ do: 'follow', target: 'Z' }],
    FS: [{ do: 'run', at: 0.25, path: [{ x: 0.55, y: 11.8 }] },
      { do: 'follow', target: 'RB', at: 1.4, for: 3.35, offset: { x: -0.55, y: 12 } },
      { do: 'follow', target: 'RB', offset: { x: -2, y: 1 } }],
  }),
  ball: { events: [{ type: 'snap', to: 'QB' }, { type: 'handoff', to: 'RB', at: 0.8 }] },
}
