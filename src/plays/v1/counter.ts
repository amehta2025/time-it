import type { Play } from '../../engine'
import { lineup } from './lineup'

export const counter: Play = {
  version: 1, id: 'counter', name: 'Counter',
  players: lineup({
    QB: {
      job: 'Hand the ball to the running back.',
      why: 'Meeting him on his first step helps sell the fake.',
      actions: [{ do: 'run', path: [{ x: 1.42, y: -6.7 }] }],
    },
    RB: {
      job: 'Step left, take the ball and run wide right.',
      why: 'Your first step draws defenders away from the run.',
      actions: [{ do: 'run', path: [
        { x: 2.4, y: -6.5 }, { x: 7.8, y: -3.5 }, { x: 10, y: 2 }, { x: 9, y: 15 },
      ] }],
    },
    LG: {
      job: 'Run behind the line to the right and block the outside rusher.',
      why: 'You keep him inside so the runner can get around him.',
      actions: [{ do: 'run', path: [{ x: -0.7, y: -3.3 }, { x: 3.8, y: -2.85 }] },
        { do: 'block', target: 'RE' }],
    },
    LT: {
      job: 'Follow the left guard and block the defender chasing him.',
      why: 'You keep the runner safe from behind.',
      actions: [{ do: 'run', path: [{ x: -3, y: -4.2 }, { x: 0.3, y: -4.65 }] },
        { do: 'block', target: 'WLB' }],
    },
    C: {
      job: 'Snap the ball and block the defender on your left.',
      why: 'You cover the space the left guard leaves behind.',
      actions: [{ do: 'block', target: 'LDT' }],
    },
    RG: {
      job: 'Hold the defender in front of you to the left of the run.',
      why: 'The runner needs a clear lane on your right.',
      actions: [{ do: 'run', path: [{ x: 1.25, y: -1.4 }] }, { do: 'block', target: 'RDT' }],
    },
    RT: {
      job: 'Step left to help the right guard block the inside rusher.',
      why: 'You leave room for the left guard to meet the outside rusher.',
      actions: [{ do: 'block', target: 'RDT' }],
    },
    Y: {
      job: 'Run upfield and block the defender coming from the middle.',
      why: 'You keep him from chasing the runner across the field.',
      actions: [{ do: 'run', path: [{ x: 7.9, y: 2.35 }] }, { do: 'block', target: 'MLB' }],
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
    LE: [{ do: 'run', at: 0.3, path: [{ x: -4.5, y: -6.8 }, { x: 2.5, y: -9 }] },
      { do: 'follow', target: 'RB', offset: { x: 0, y: -3 } }],
    LDT: [{ do: 'follow', at: 0.25, target: 'C' }],
    RDT: [{ do: 'follow', at: 0.45, target: 'RG' }],
    RE: [{ do: 'run', at: 0.25, path: [{ x: 5.9, y: -1.65 }] }, { do: 'follow', target: 'LG' }],
    WLB: [{ do: 'follow', at: 0.45, target: 'LT', offset: { x: 1, y: 1 } }],
    MLB: [{ do: 'follow', at: 0.45, target: 'Y', offset: { x: -1, y: 2 } }],
    NB: [{ do: 'follow', target: 'H' }],
    SS: [{ do: 'guard', area: { x: [10, 18], y: [3, 13] } }],
    LCB: [{ do: 'follow', target: 'X' }],
    RCB: [{ do: 'follow', target: 'Z' }],
    FS: [{ do: 'guard', area: { x: [-7, 7], y: [10, 24] } }],
  }),
  ball: { events: [{ type: 'snap', to: 'QB' }, { type: 'handoff', to: 'RB', at: 0.8 }] },
}
