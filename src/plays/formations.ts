import type { Role, Team } from '../engine'

/** Where one team lines up, by label and role. Yards, with the ball at (0, 0) and the offense's right as +x. */
export interface FormationData {
  id: string
  name: string
  team: Team
  spots: readonly { label: string; role: Role; x: number; y: number }[]
}

const line = [
  { label: 'LT', role: 'OL', x: -4.4, y: -1.6 },
  { label: 'LG', role: 'OL', x: -2.2, y: -1.4 },
  { label: 'C', role: 'OL', x: 0, y: -1.2 },
  { label: 'RG', role: 'OL', x: 2.2, y: -1.4 },
  { label: 'RT', role: 'OL', x: 4.4, y: -1.6 },
] as const

/** Shotgun, two receivers on each side. The spots Dagger uses. */
export const gunDoubles: FormationData = {
  id: 'gun-doubles', name: 'Gun doubles', team: 'offense',
  spots: [
    { label: 'X', role: 'WR', x: -20, y: -1.2 },
    { label: 'H', role: 'WR', x: -12, y: -2.2 },
    ...line,
    { label: 'Y', role: 'TE', x: 6.8, y: -1.4 },
    { label: 'Z', role: 'WR', x: 18.5, y: -2.2 },
    { label: 'QB', role: 'QB', x: 0, y: -6.2 },
    { label: 'RB', role: 'RB', x: 3.6, y: -6.4 },
  ],
}

/** Shotgun, three receivers to the right and one to the left. */
export const gunTripsRight: FormationData = {
  id: 'gun-trips-right', name: 'Gun trips right', team: 'offense',
  spots: [
    { label: 'X', role: 'WR', x: -20, y: -1.2 },
    ...line,
    { label: 'Y', role: 'TE', x: 9, y: -2.2 },
    { label: 'H', role: 'WR', x: 13.5, y: -2.2 },
    { label: 'Z', role: 'WR', x: 18.5, y: -1.2 },
    { label: 'QB', role: 'QB', x: 0, y: -6.2 },
    { label: 'RB', role: 'RB', x: -3.6, y: -6.4 },
  ],
}

/** Quarterback under center, fullback and running back stacked behind him. */
export const iFormation: FormationData = {
  id: 'i-formation', name: 'I formation', team: 'offense',
  spots: [
    { label: 'X', role: 'WR', x: -20, y: -1.2 },
    ...line,
    { label: 'Y', role: 'TE', x: 6.6, y: -1.6 },
    { label: 'Z', role: 'WR', x: 18.5, y: -2.2 },
    { label: 'QB', role: 'QB', x: 0, y: -2.2 },
    { label: 'FB', role: 'FB', x: 0, y: -5 },
    { label: 'RB', role: 'RB', x: 0, y: -7.2 },
  ],
}

/** Four linemen, two linebackers and five defensive backs. The spots Dagger's defense uses. */
export const nickel: FormationData = {
  id: 'nickel', name: 'Nickel', team: 'defense',
  spots: [
    { label: 'DE', role: 'DL', x: -5.4, y: 1.4 },
    { label: 'DT', role: 'DL', x: -1.2, y: 1.4 },
    { label: 'DT', role: 'DL', x: 1.8, y: 1.4 },
    { label: 'DE', role: 'DL', x: 5, y: 1.4 },
    { label: 'WIL', role: 'LB', x: -3.4, y: 5.4 },
    { label: 'MIK', role: 'LB', x: 2.4, y: 5.4 },
    { label: 'NB', role: 'CB', x: -10.6, y: 5.8 },
    { label: 'SS', role: 'S', x: 9.4, y: 6.4 },
    { label: 'CB', role: 'CB', x: -22.2, y: 8 },
    { label: 'CB', role: 'CB', x: 21, y: 8 },
    { label: 'FS', role: 'S', x: 0, y: 13 },
  ],
}

/** Four linemen, three linebackers, two cornerbacks and two safeties. */
export const fourThree: FormationData = {
  id: 'four-three', name: '4-3', team: 'defense',
  spots: [
    { label: 'DE', role: 'DL', x: -5.4, y: 1.4 },
    { label: 'DT', role: 'DL', x: -1.2, y: 1.4 },
    { label: 'DT', role: 'DL', x: 1.8, y: 1.4 },
    { label: 'DE', role: 'DL', x: 5, y: 1.4 },
    { label: 'WIL', role: 'LB', x: -4.5, y: 5 },
    { label: 'MIK', role: 'LB', x: 0, y: 5.5 },
    { label: 'SAM', role: 'LB', x: 4.5, y: 5 },
    { label: 'CB', role: 'CB', x: -20, y: 7 },
    { label: 'CB', role: 'CB', x: 18.5, y: 7 },
    { label: 'SS', role: 'S', x: 6, y: 11 },
    { label: 'FS', role: 'S', x: -6, y: 12 },
  ],
}

export const FORMATIONS: readonly FormationData[] = [gunDoubles, gunTripsRight, iFormation, nickel, fourThree]
