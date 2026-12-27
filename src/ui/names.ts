import type { Play, Player, Role, Team } from '../engine'

/** What each role is called, for screen readers. */
const ROLES: Record<Role, string> = {
  QB: 'Quarterback', RB: 'Running back', FB: 'Fullback', WR: 'Receiver', TE: 'Tight end', OL: 'Lineman',
  DL: 'Defensive lineman', LB: 'Linebacker', CB: 'Cornerback', S: 'Safety',
}

/** Labels coaches use that already say who the player is, on each team. A defender labelled "C" is not a center. */
const KNOWN: Record<Team, Record<string, string>> = {
  offense: {
    QB: 'Quarterback', RB: 'Running back', FB: 'Fullback',
    LT: 'Left tackle', LG: 'Left guard', C: 'Center', RG: 'Right guard', RT: 'Right tackle',
  },
  defense: {
    DE: 'Defensive end', DT: 'Defensive tackle', NT: 'Nose tackle', CB: 'Cornerback', NB: 'Nickel back',
    SS: 'Strong safety', FS: 'Free safety', WIL: 'Weak-side linebacker', MIK: 'Middle linebacker', SAM: 'Strong-side linebacker',
  },
}

/**
 * A player's name for screen readers: "Left tackle", "Receiver X", "Tight end Y". A label two teammates share,
 * such as two cornerbacks, gets the side of the ball he lines up on, so every name in the play is different.
 */
export function nameOf(play: Play, player: Player): string {
  const known = Object.hasOwn(KNOWN[player.team], player.label) ? KNOWN[player.team][player.label] : undefined
  let name = known ?? `${ROLES[player.role]} ${player.label}`
  const twins = play.players.filter((p) => p.team === player.team && p.label === player.label)
  if (twins.length > 1) {
    const side = player.start.x < 0 ? 'left' : player.start.x > 0 ? 'right' : 'middle'
    name = `${side[0].toUpperCase()}${side.slice(1)} ${name[0].toLowerCase()}${name.slice(1)}`
    // Still the same, for example two on the same side: number them in the play's order.
    const same = twins.filter((p) => Math.sign(p.start.x) === Math.sign(player.start.x))
    if (same.length > 1) name += ` ${same.indexOf(player) + 1}`
  }
  return name
}

/** A label nobody on his team has yet: the next free letter on offense, "D1", "D2" and so on on defense. */
export function freeLabel(play: Play, team: Team): string {
  const used = new Set(play.players.filter((p) => p.team === team).map((p) => p.label))
  if (team === 'offense') {
    for (const letter of 'XZYHFABEGJKMNPRSTUVW') if (!used.has(letter)) return letter
  }
  for (let n = 1; ; n++) if (!used.has(`D${n}`)) return `D${n}`
}

/** The players in picking order: offense with the line last, then defense, each in the play's order. */
export function pickingOrder(play: Play): Player[] {
  const offense = play.players.filter((p) => p.team === 'offense')
  return [
    ...offense.filter((p) => p.role !== 'OL'),
    ...offense.filter((p) => p.role === 'OL'),
    ...play.players.filter((p) => p.team === 'defense'),
  ]
}
