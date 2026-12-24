import type { PlayInput } from '../engine/legacy'

const passBlock = {
  job: 'Keep your defender away from the quarterback.',
  why: 'The two crossing receivers need a moment to meet and get free.',
  steps: [{ do: 'pass-block' as const }],
}

export const mesh: PlayInput = {
  id: 'mesh',
  name: 'Mesh',
  formation: 'gun-doubles',
  defense: 'cover-3',
  assignments: {
    H: {
      job: 'Cross to the right, just under the tight end.',
      why: 'Defenders chasing you both run into each other.',
      steps: [{ do: 'route', route: 'drag', depth: 5, side: 'right' }],
    },
    Y: {
      job: 'Cross to the left, just over the slot receiver.',
      why: 'You two pass so close that defenders cannot follow cleanly.',
      steps: [{ do: 'route', route: 'drag', depth: 6, side: 'left' }],
    },
    X: {
      job: 'Run 12 yards, then turn back to the quarterback.',
      why: 'You sit in the space behind the linebackers.',
      steps: [{ do: 'route', route: 'curl', depth: 12 }],
    },
    Z: {
      job: 'Run 14 yards, then cut to the corner.',
      why: 'You are the deep throw if the defense crowds the middle.',
      steps: [{ do: 'route', route: 'corner', depth: 14 }],
    },
    RB: {
      job: 'Check for a blitz, then run to the right sideline.',
      why: 'You pull one more defender away from the crossing routes.',
      steps: [
        { do: 'check-block', for: 0.6 },
        { do: 'route', route: 'flat', side: 'right' },
      ],
    },
    QB: {
      job: 'Look deep first, then throw to whoever comes free underneath.',
      why: 'Someone usually gets open right after the two receivers cross.',
      steps: [
        { do: 'drop', steps: 3 },
        { do: 'read', order: ['Z', 'H', 'Y', 'X'] },
      ],
    },
    LT: passBlock,
    LG: passBlock,
    C: passBlock,
    RG: passBlock,
    RT: passBlock,
  },
}
