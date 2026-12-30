import type { EntityRole } from './EntityDot'

/**
 * The one size rule: everything drawn on the map has a size in screen pixels,
 * times this step. Up to a laptop's width it is 1; a large screen, seen from
 * further away, gets a little more. Never sized by the map's own scale, or dots
 * outgrow the names beside them.
 */
export function sizeStep(screenWidth: number): number {
  return 1 + 0.36 * Math.max(0, Math.min(1, (screenWidth - 1280) / 1280))
}

export const NAME_PX = 11
/** From the edge of a dot to its name. */
export const NAME_GAP_PX = 4
export const OFFSET_PX = 12
export const ARC_PX = { glow: 4.6, line: 1.7 }

/**
 * Source and target are already drawn large, and hovering one opens its card.
 * Growing the mark as well is a third signal for the same thing.
 */
const grows = (role: EntityRole, hovered: boolean) => hovered && role === 'none'

/** Visible radius of a city dot, in px. */
export function cityDotRadius(role: EntityRole, minor: boolean, hovered: boolean): number {
  const base = role !== 'none' ? 6.5 : minor ? 1.6 : 3.5
  return grows(role, hovered) ? base * 1.8 : base
}

/** The size of a plane, on the same terms. */
export function airportMarkSize(role: EntityRole, minor: boolean, hovered: boolean): number {
  const base = role !== 'none' ? 20 : minor ? 13 : 16
  return grows(role, hovered) ? base * 1.45 : base
}

/**
 * How faint a mark is drawn: solid for the ones that answer the query, nearly so
 * for one with its name beside it. The rest depends on the theme.
 */
export function dotOpacity(role: EntityRole, minor: boolean, hovered: boolean, named: boolean): number | string {
  if (role !== 'none' || hovered || named) return 1
  return minor ? 0.25 : 'var(--map-dot-opacity)'
}
