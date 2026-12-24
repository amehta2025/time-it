import type { PlayInput } from '../engine/legacy'

const downBlock = {
  job: 'Push your defender to the left.',
  why: 'You wall him off so the runner has space on the right.',
  steps: [{ do: 'run-block' as const, side: 'left' as const }],
}
const stalkBlock = {
  job: 'Block the defender in front of you downfield.',
  why: 'One good block out here turns a short run into a long one.',
  steps: [{ do: 'stalk-block' as const }],
}

export const counter: PlayInput = {
  id: 'counter',
  name: 'Counter',
  formation: 'gun-doubles',
  defense: 'cover-3',
  assignments: {
    LG: {
      job: 'Run behind the line to the right and push the end outside.',
      why: 'You open the hole, and the defense did not expect you there.',
      steps: [{ do: 'pull', side: 'right', then: 'kick-out' }],
    },
    LT: {
      job: 'Follow the guard and lead the runner through the hole.',
      why: 'You block the first linebacker who shows up.',
      steps: [{ do: 'pull', side: 'right', then: 'lead' }],
    },
    RB: {
      job: 'Step left, then take the ball and run right.',
      why: 'Your first step makes the defense lean the wrong way.',
      steps: [
        { do: 'fake-step', side: 'left' },
        { do: 'carry', side: 'right' },
      ],
    },
    QB: {
      job: 'Hand the ball to the running back.',
      why: 'A calm hand-off keeps the fake believable.',
      steps: [{ do: 'hand-off', to: 'RB' }],
    },
    C: downBlock,
    RG: downBlock,
    RT: downBlock,
    Y: downBlock,
    X: stalkBlock,
    H: stalkBlock,
    Z: stalkBlock,
  },
}
