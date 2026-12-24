import type { PlayInput } from '../engine'

const passBlock = {
  job: 'Keep your defender away from the quarterback.',
  why: 'The dig takes time to open, so the throw needs time too.',
  steps: [{ do: 'pass-block' as const }],
}

export const dagger: PlayInput = {
  id: 'dagger',
  name: 'Dagger',
  formation: 'gun-doubles',
  defense: 'cover-3',
  assignments: {
    X: {
      job: 'Run 15 yards, then cut inside.',
      why: "You're filling the space the slot just cleared.",
      steps: [{ do: 'route', route: 'dig', depth: 15 }],
    },
    H: {
      job: 'Sprint straight up the field.',
      why: 'You pull the deep safety away from the dig.',
      steps: [{ do: 'route', route: 'seam' }],
    },
    Y: {
      job: 'Run a short route across to the left.',
      why: 'You tempt the linebackers to step up, away from the dig.',
      steps: [{ do: 'route', route: 'drag', depth: 5, side: 'left' }],
    },
    Z: {
      job: 'Run deep down the right side.',
      why: 'You keep the far cornerback out of the play.',
      steps: [{ do: 'route', route: 'go' }],
    },
    RB: {
      job: 'Check for a blitz, then run to the right sideline.',
      why: 'You protect first, then give the quarterback a safe short throw.',
      steps: [
        { do: 'check-block', for: 1 },
        { do: 'route', route: 'flat', side: 'right' },
      ],
    },
    QB: {
      job: 'Drop back and throw as X makes his cut.',
      why: 'If you wait until he is open, the defense has time to close.',
      steps: [
        { do: 'drop', steps: 3 },
        { do: 'read', order: ['H', 'X', 'Y'] },
      ],
    },
    LT: passBlock,
    LG: passBlock,
    C: passBlock,
    RG: passBlock,
    RT: passBlock,
  },
}
