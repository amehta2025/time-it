import type { Play, Player, Role, Route, RouteName, Team } from '../engine'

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

/** Each route name, said plainly the way a coach would explain it the first time. */
const ROUTE_WORDS: Record<RouteName, string> = {
  go: 'a go, straight down the field',
  flat: 'a flat, out to the sideline close to the line',
  drag: 'a drag, across the field close to the line',
  slant: 'a slant, angling inside',
  out: 'an out, a cut to the sideline',
  in: 'an in, a cut to the middle',
  curl: 'a curl, turning back to the ball',
  comeback: 'a comeback, turning back toward the sideline',
  corner: 'a corner, angling to the sideline deep',
  post: 'a post, angling to the middle deep',
  wheel: 'a wheel, out to the side then up the field',
}

/** A recognised route in words: "a post, angling to the middle deep, breaking at 12 yards". */
export function routeWords(route: Route): string {
  return route.depth === undefined ? ROUTE_WORDS[route.name] : `${ROUTE_WORDS[route.name]}, breaking at ${route.depth} yards`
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
