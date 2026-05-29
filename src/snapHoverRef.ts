import type { MutableRefObject } from 'react'
import { EMPTY_SNAP_HOVER, type SnapHoverState } from './snap'

export type SnapHoverRef = MutableRefObject<SnapHoverState>

export function createSnapHoverRef(): SnapHoverRef {
  return { current: { ...EMPTY_SNAP_HOVER, point: EMPTY_SNAP_HOVER.point.clone() } }
}
