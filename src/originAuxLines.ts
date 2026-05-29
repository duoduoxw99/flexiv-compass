import * as THREE from 'three'
import { computeFrame } from './mathFrame'
import { mergePointsForPreview } from './frameStatus'
import type { AuxLineStyle, PointData, PointId, XoyState } from './xoyState'

const EPS = 1e-5

export type OriginAuxSegment = {
  sel: '[data-ov="aux-px"]' | '[data-ov="aux-pxy"]'
  from: THREE.Vector3
  to: THREE.Vector3
}

export function getOriginAuxLineAppearance(style: AuxLineStyle): {
  stroke: string
  width: number
  dash: string | undefined
  opacity: number
} {
  switch (style) {
    case 'whiteSolid':
      return { stroke: '#ffffff', width: 1.25, dash: undefined, opacity: 0.9 }
    case 'purpleSolid':
      return { stroke: '#B35CFF', width: 1.25, dash: undefined, opacity: 0.9 }
    case 'whiteDashed':
    default:
      return { stroke: '#ffffff', width: 1.25, dash: '5 4', opacity: 0.9 }
  }
}

const AUX_STYLE_ORDER: AuxLineStyle[] = ['whiteDashed', 'whiteSolid', 'purpleSolid']

export const AUX_LINE_STYLE_LABELS: Record<AuxLineStyle, string> = {
  whiteDashed: 'White dashed',
  whiteSolid: 'White solid',
  purpleSolid: 'Purple solid',
}

export function nextAuxLineStyle(current: AuxLineStyle): AuxLineStyle {
  const i = AUX_STYLE_ORDER.indexOf(current)
  return AUX_STYLE_ORDER[(i + 1) % AUX_STYLE_ORDER.length]
}

function segmentsPersistent(
  points: Record<PointId, PointData>,
  picking: PointId | null,
  hover: THREE.Vector3 | null,
): OriginAuxSegment[] {
  const merged = mergePointsForPreview(points, picking, hover)
  if (!merged.O) return []
  const o = merged.O
  const out: OriginAuxSegment[] = []

  if (merged.Px && merged.Px.distanceTo(o) >= EPS) {
    out.push({ sel: '[data-ov="aux-px"]', from: o, to: merged.Px })
  }

  if (merged.Px && merged.Pxy && merged.Px.distanceTo(o) >= EPS) {
    const f = computeFrame(o, merged.Px, merged.Pxy)
    if (f.ok) {
      out.push({ sel: '[data-ov="aux-pxy"]', from: o, to: merged.Pxy })
    }
  }

  return out
}

function segmentsPickOnly(
  points: Record<PointId, PointData>,
  picking: PointId | null,
  hover: THREE.Vector3 | null,
): OriginAuxSegment[] {
  if (!picking || !hover) return []

  const merged = mergePointsForPreview(points, picking, hover)
  if (!merged.O) return []
  const o = merged.O

  if (picking === 'Px' && merged.Px && merged.Px.distanceTo(o) >= EPS) {
    return [{ sel: '[data-ov="aux-px"]', from: o, to: merged.Px }]
  }

  if (picking === 'Pxy' && merged.Pxy) {
    const px = merged.Px ?? points.Px.value
    if (!px || px.distanceTo(o) < EPS) return []
    const f = computeFrame(o, px, merged.Pxy)
    if (f.ok) {
      return [{ sel: '[data-ov="aux-pxy"]', from: o, to: merged.Pxy }]
    }
  }

  return []
}

/** 计算当前应绘制的原点辅助线段 */
export function computeOriginAuxSegments(xoy: XoyState): OriginAuxSegment[] {
  if (xoy.confirmed) return []

  const { picking, hoverPreview: hover } = xoy

  if (xoy.auxLineMode === 'pickOnly') {
    return segmentsPickOnly(xoy.points, picking, hover)
  }

  if (xoy.pointDisplayMode !== 'allMarks') return []
  return segmentsPersistent(xoy.points, picking, hover)
}
