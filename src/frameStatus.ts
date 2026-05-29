import * as THREE from 'three'
import { computeFrame, type FrameValidity } from './mathFrame'
import type { BuildMode, PointData, PointId } from './xoyState'

export type FrameErrorReason = 'px_coincident' | 'pxy_collinear'

const ERROR_MSG: Record<FrameErrorReason, string> = {
  px_coincident: 'Px coincides with origin O; cannot define the X axis.',
  pxy_collinear: 'Pxy lies on the X axis; cannot define the XOY plane.',
}

export const DEFAULT_COORD = new THREE.Vector3(0, 0, 0)

export function frameErrorMessage(reason: FrameErrorReason): string {
  return ERROR_MSG[reason]
}

/** 仅已激活点参与运算（不含默认 0.00） */
export function usesOnlyActivatedPoints(buildMode: BuildMode): boolean {
  return buildMode === 'sequential' || buildMode === 'freeOrder'
}

export function effectivePoint(p: PointData, buildMode: BuildMode): THREE.Vector3 {
  if (p.defined && p.value) return p.value.clone()
  if (buildMode === 'free') return DEFAULT_COORD.clone()
  return DEFAULT_COORD.clone()
}

export function effectivePoints(
  points: Record<PointId, PointData>,
  buildMode: BuildMode,
): { O: THREE.Vector3; Px: THREE.Vector3; Pxy: THREE.Vector3 } {
  return {
    O: effectivePoint(points.O, buildMode),
    Px: effectivePoint(points.Px, buildMode),
    Pxy: effectivePoint(points.Pxy, buildMode),
  }
}

export type GeometryStatus =
  | { kind: 'inactive' }
  | { kind: 'incomplete' }
  | { kind: 'valid'; frame: Extract<FrameValidity, { ok: true }> }
  | { kind: 'error'; reason: FrameErrorReason }

const EPS = 1e-6

/** 仅基于已激活点评估；支持渐进（不必三点齐） */
function evaluateActivatedOnly(points: Record<PointId, PointData>): GeometryStatus {
  const { O, Px, Pxy } = points

  if (!O.defined || !O.value) {
    return { kind: 'incomplete' }
  }

  const o = O.value

  if (Px.defined && Px.value && Px.value.distanceTo(o) < EPS) {
    return { kind: 'error', reason: 'px_coincident' }
  }

  if (
    Px.defined &&
    Px.value &&
    Pxy.defined &&
    Pxy.value
  ) {
    const f = computeFrame(o, Px.value, Pxy.value)
    if (f.ok) return { kind: 'valid', frame: f }
    return { kind: 'error', reason: f.reason }
  }

  return { kind: 'incomplete' }
}

export function evaluateGeometry(
  points: Record<PointId, PointData>,
  buildMode: BuildMode,
  freeCalcActive: boolean,
): GeometryStatus {
  if (buildMode === 'free') {
    if (!freeCalcActive) return { kind: 'inactive' }
    const { O, Px, Pxy } = effectivePoints(points, buildMode)
    const f = computeFrame(O, Px, Pxy)
    if (f.ok) return { kind: 'valid', frame: f }
    return { kind: 'error', reason: f.reason }
  }

  return evaluateActivatedOnly(points)
}

export function canConfirmFrame(
  points: Record<PointId, PointData>,
  buildMode: BuildMode,
  freeCalcActive: boolean,
): boolean {
  return evaluateGeometry(points, buildMode, freeCalcActive).kind === 'valid'
}

export function shouldDrawFramePreview(
  buildMode: BuildMode,
  freeCalcActive: boolean,
): boolean {
  if (buildMode === 'free') return freeCalcActive
  return true
}

export function showPlaceholderInputs(buildMode: BuildMode): boolean {
  return usesOnlyActivatedPoints(buildMode)
}

export type MergedPreviewPoints = {
  O: THREE.Vector3 | null
  Px: THREE.Vector3 | null
  Pxy: THREE.Vector3 | null
}

/** 已激活点 + 当前选点 hover（若有）合并为预览用三点 */
export function mergePointsForPreview(
  points: Record<PointId, PointData>,
  picking: PointId | null,
  hover: THREE.Vector3 | null,
): MergedPreviewPoints {
  const resolve = (id: PointId): THREE.Vector3 | null => {
    if (picking === id && hover) return hover.clone()
    const p = points[id]
    if (p.defined && p.value) return p.value.clone()
    return null
  }
  return { O: resolve('O'), Px: resolve('Px'), Pxy: resolve('Pxy') }
}

export type ProgressivePreview =
  | { kind: 'none' }
  | { kind: 'origin'; o: THREE.Vector3 }
  | { kind: 'x_only'; o: THREE.Vector3; pxDir: THREE.Vector3 }
  | { kind: 'full'; o: THREE.Vector3; frame: Extract<FrameValidity, { ok: true }> }
  | { kind: 'error'; o: THREE.Vector3; reason: FrameErrorReason }

/** 渐进预览：任意已填点与 hover 组合，能建系则返回 full */
export function evaluateProgressivePreview(merged: MergedPreviewPoints): ProgressivePreview {
  if (!merged.O) return { kind: 'none' }
  const o = merged.O

  if (!merged.Px) {
    return { kind: 'origin', o }
  }

  const toPx = merged.Px.clone().sub(o)
  if (toPx.lengthSq() < EPS * EPS) {
    return { kind: 'error', o, reason: 'px_coincident' }
  }
  const pxDir = toPx.normalize()

  if (!merged.Pxy) {
    return { kind: 'x_only', o, pxDir }
  }

  const f = computeFrame(o, merged.Px, merged.Pxy)
  if (f.ok) return { kind: 'full', o, frame: f }
  return { kind: 'error', o, reason: f.reason }
}
