import type { Play } from '../../engine'
import { lineup } from './lineup'

export const counter: Play = {
  version: 1, id: 'counter', name: 'Counter',
  players: lineup({
    QB: {
      job: 'Hand the ball to the running back.',
      why: 'The pause gives the two blockers time to cross behind the line.',
      actions: [{ do: 'run', path: [{ x: -0.2, y: -6.2 }] }],
    },
    RB: {
      job: 'Step left, take the ball and follow the left tackle to the right.',
      why: 'Your first step draws defenders away from the run.',
      actions: [{ do: 'run', path: [{ x: 1.1, y: -6.6 }] }, { do: 'wait', for: 1.05 },
        { do: 'run', speed: 3, path: [{ x: 4.4, y: -6.4 }, { x: 5.3, y: -3.5 }] },
        { do: 'run', path: [{ x: 7.45, y: 2 }, { x: 9, y: 15 }] }],
    },
    LG: {
      job: 'Run behind the line to the right and block the outside rusher.',
      why: 'Keeping him outside opens a lane for the runner.',
      actions: [{ do: 'run', path: [{ x: -1.9, y: -3.4 }, { x: 6.9, y: -2.9 }] },
        { do: 'block', target: 'RE' }],
    },
    LT: {
      job: 'Follow the left guard across and lead the runner upfield.',
      why: 'You can reach the linebacker before he reaches the runner.',
      actions: [{ do: 'run', path: [{ x: -4, y: -4.6 }, { x: 3.9, y: -4.4 }, { x: 4.65, y: -2.6 }] },
        { do: 'block', target: 'MLB' }],
    },
    C: {
      job: 'Snap the ball and block the tackle on your left.',
      why: 'You cover the space the left guard leaves behind.',
      actions: [{ do: 'block', target: 'LDT' }],
    },
    RG: {
      job: 'Hold the tackle in front of you to the left of the run.',
      why: 'The runner needs a clear lane on your right.',
      actions: [{ do: 'run', path: [{ x: 1.25, y: -1.4 }] }, { do: 'block', target: 'RDT' }],
    },
    RT: {
      job: 'Step left to help the right guard block the inside tackle.',
      why: 'You leave room for the left guard to meet the outside rusher.',
      actions: [{ do: 'block', target: 'RDT' }],
    },
    Y: {
      job: 'Move inside and block the linebacker coming from the left.',
      why: 'You keep him from chasing the runner across the field.',
      actions: [{ do: 'run', path: [{ x: 7.8, y: 3.8 }, { x: 3.6, y: 5.8 }] }, { do: 'block', target: 'WLB' }],
    },
    X: {
      job: 'Run upfield and block the cornerback on the left.',
      why: 'You keep him on the far side of the play.',
      actions: [{ do: 'block', target: 'LCB' }],
    },
    H: {
      job: 'Block the defender lined up across from you.',
      why: 'He has to get past you to chase the runner.',
      actions: [{ do: 'block', target: 'NB' }],
    },
    Z: {
      job: 'Block the cornerback on the right.',
      why: 'The runner may need room near the sideline.',
      actions: [{ do: 'block', target: 'RCB' }],
    },
  }, {
    LE: [{ do: 'run', path: [{ x: -7, y: -5 }, { x: -3, y: -9 }] }],
    LDT: [{ do: 'follow', target: 'C' }],
    RDT: [{ do: 'follow', at: 0.45, target: 'RG' }],
    RE: [{ do: 'run', at: 1.15, path: [{ x: 9.3, y: -2.9 }] }, { do: 'follow', at: 3.55, target: 'LG' }],
    WLB: [{ do: 'follow', target: 'Y', at: 2.25 }],
    MLB: [{ do: 'run', at: 1, path: [{ x: 4.15, y: 2 }] }, { do: 'follow', target: 'LT', at: 4.1 }],
    NB: [{ do: 'follow', target: 'H' }],
    SS: [{ do: 'guard', area: { x: [10, 18], y: [3, 13] } }],
    LCB: [{ do: 'follow', target: 'X' }],
    RCB: [{ do: 'follow', target: 'Z' }],
    FS: [{ do: 'guard', area: { x: [-7, 7], y: [10, 24] } }],
  }),
  ball: { events: [{ type: 'snap', to: 'QB' }, { type: 'handoff', to: 'RB', at: 1.1 }] },
}
