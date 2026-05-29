import * as THREE from 'three'

const R = 1
const HALF_H = 1
const Y_BOTTOM = -HALF_H
const Y_TOP = HALF_H

const SNAP_RADIUS_POINT = 0.12
const SNAP_RADIUS_EDGE = 0.1
const SNAP_RADIUS_FACE = 0.09
/** 底/顶面中心：屏幕像素吸附半径 */
const SNAP_CENTER_SCREEN_PX = 18
/** 滞后：离开当前吸附特征需超出进入阈值的倍数 */
const STICKY_RELEASE = 1.45

export const SNAP_HINT_DIST = 0.14

export const SNAP_PURPLE = {
  faceFill: 'rgba(119, 85, 255, 0.25)',
  faceStroke: '#B35CFF',
  edgeStroke: '#B35CFF',
} as const

export type SnapFeatureKind = 'none' | 'point' | 'edge' | 'face'

export type SnapEdgeId = 'bottomRim' | 'topRim' | 'vert0' | 'vert90' | 'vert180' | 'vert270'
export type SnapFaceId = 'bottomCap' | 'topCap'

export type SnapHoverState = {
  snapped: boolean
  feature: SnapFeatureKind
  edgeId?: SnapEdgeId
  faceId?: SnapFaceId
  point: THREE.Vector3
}

export const EMPTY_SNAP_HOVER: SnapHoverState = {
  snapped: false,
  feature: 'none',
  point: new THREE.Vector3(),
}

const _v = new THREE.Vector3()
const _rim = new THREE.Vector3()
const CAP_CENTERS: { y: number }[] = [
  { y: Y_BOTTOM },
  { y: Y_TOP },
]

/** 与普通圆柱一致：半径 1，高度 2，中心在原点 */
export function buildCylinderSnapPoints(): THREE.Vector3[] {
  const y0 = Y_BOTTOM
  const y1 = Y_TOP
  const out: THREE.Vector3[] = []

  out.push(new THREE.Vector3(0, y0, 0), new THREE.Vector3(0, y1, 0))

  const segments = 16
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2
    const x = Math.cos(a) * R
    const z = Math.sin(a) * R
    out.push(new THREE.Vector3(x, y0, z), new THREE.Vector3(x, y1, z))
  }

  const sideAngles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]
  for (const a of sideAngles) {
    out.push(new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R))
  }

  return out
}

export function raycastCapDisc(
  ray: THREE.Ray,
  yCap: number,
  radius = R,
  forwardOnly = false,
): THREE.Vector3 | null {
  const dy = ray.direction.y
  if (Math.abs(dy) < 1e-10) return null
  const t = (yCap - ray.origin.y) / dy
  if (forwardOnly && t <= 1e-5) return null
  if (Math.abs(t) <= 1e-5) return null
  const x = ray.origin.x + t * ray.direction.x
  const z = ray.origin.z + t * ray.direction.z
  if (x * x + z * z > radius * radius + 1e-6) return null
  return new THREE.Vector3(x, yCap, z)
}

function screenDistToWorld(
  camera: THREE.Camera,
  rect: DOMRect,
  clientX: number,
  clientY: number,
  world: THREE.Vector3,
): number {
  const p = world.clone().project(camera)
  const sx = (p.x * 0.5 + 0.5) * rect.width
  const sy = (-p.y * 0.5 + 0.5) * rect.height
  const cx = clientX - rect.left
  const cy = clientY - rect.top
  return Math.hypot(sx - cx, sy - cy)
}

function screenOverCapDisc(
  camera: THREE.Camera,
  rect: DOMRect,
  clientX: number,
  clientY: number,
  yCap: number,
  radius = R,
  marginPx = 10,
): boolean {
  const cx = clientX - rect.left
  const cy = clientY - rect.top
  const w = rect.width
  const h = rect.height
  if (w <= 0 || h <= 0) return false

  const center = new THREE.Vector3(0, yCap, 0)
  const cProj = center.clone().project(camera)
  const scx = (cProj.x * 0.5 + 0.5) * w
  const scy = (-cProj.y * 0.5 + 0.5) * h

  let maxRx = 0
  let maxRy = 0
  const samples = 16
  for (let i = 0; i < samples; i++) {
    const a = (i / samples) * Math.PI * 2
    _v.set(Math.cos(a) * radius, yCap, Math.sin(a) * radius)
    const p = _v.project(camera)
    const sx = (p.x * 0.5 + 0.5) * w
    const sy = (-p.y * 0.5 + 0.5) * h
    maxRx = Math.max(maxRx, Math.abs(sx - scx))
    maxRy = Math.max(maxRy, Math.abs(sy - scy))
  }

  const dx = (cx - scx) / (maxRx + marginPx + 1e-6)
  const dy = (cy - scy) / (maxRy + marginPx + 1e-6)
  return dx * dx + dy * dy <= 1
}

/** 吸附探测点：圆盘投影内用射线-圆盘交点，避免被侧面 rawHit 拉偏 */
function buildSnapProbe(
  ray: THREE.Ray,
  rawHit: THREE.Vector3,
  camera: THREE.Camera,
  screen: { clientX: number; clientY: number; rect: DOMRect },
): THREE.Vector3 {
  let bestCap: THREE.Vector3 | null = null
  let bestScreen = Infinity

  for (const { y } of CAP_CENTERS) {
    if (!screenOverCapDisc(camera, screen.rect, screen.clientX, screen.clientY, y)) {
      continue
    }
    const capHit = raycastCapDisc(ray, y, R, false)
    if (!capHit) continue
    const center = _v.set(0, y, 0)
    const sd = screenDistToWorld(camera, screen.rect, screen.clientX, screen.clientY, center)
    if (sd < bestScreen) {
      bestScreen = sd
      bestCap = capHit
    }
  }

  if (bestCap) return bestCap.clone()
  return rawHit.clone()
}

function closestOnRim(hit: THREE.Vector3, yCap: number): { point: THREE.Vector3; dist: number } {
  const dx = hit.x
  const dz = hit.z
  const len = Math.sqrt(dx * dx + dz * dz)
  if (len < 1e-8) {
    return { point: new THREE.Vector3(0, yCap, 0), dist: Math.abs(hit.y - yCap) }
  }
  const s = R / len
  _rim.set(dx * s, yCap, dz * s)
  return { point: _rim.clone(), dist: _rim.distanceTo(hit) }
}

function closestOnVertical(hit: THREE.Vector3, angle: number): { point: THREE.Vector3; dist: number } {
  const x = Math.cos(angle) * R
  const z = Math.sin(angle) * R
  const y = Math.max(Y_BOTTOM, Math.min(Y_TOP, hit.y))
  _rim.set(x, y, z)
  return { point: _rim.clone(), dist: _rim.distanceTo(hit) }
}

function closestOnCap(hit: THREE.Vector3, yCap: number): { point: THREE.Vector3; dist: number } {
  const dx = hit.x
  const dz = hit.z
  const len2 = dx * dx + dz * dz
  if (len2 <= R * R) {
    _rim.set(dx, yCap, dz)
    return { point: _rim.clone(), dist: Math.abs(hit.y - yCap) }
  }
  const rim = closestOnRim(hit, yCap)
  return { point: rim.point, dist: hit.distanceTo(rim.point) }
}

type Candidate = {
  kind: SnapFeatureKind
  edgeId?: SnapEdgeId
  faceId?: SnapFaceId
  point: THREE.Vector3
  dist: number
}

function pickBest(candidates: Candidate[]): SnapHoverState | null {
  if (candidates.length === 0) return null
  const order: Record<SnapFeatureKind, number> = { point: 0, edge: 1, face: 2, none: 3 }
  candidates.sort((a, b) => {
    const pa = order[a.kind]
    const pb = order[b.kind]
    if (pa !== pb) return pa - pb
    return a.dist - b.dist
  })
  const best = candidates[0]
  return {
    snapped: true,
    feature: best.kind,
    edgeId: best.edgeId,
    faceId: best.faceId,
    point: best.point.clone(),
  }
}

function stickyStillValid(
  prev: SnapHoverState,
  probe: THREE.Vector3,
  camera: THREE.Camera,
  screen: { clientX: number; clientY: number; rect: DOMRect },
): boolean {
  if (!prev.snapped || prev.feature === 'none') return false

  if (prev.feature === 'point') {
    return probe.distanceTo(prev.point) <= SNAP_RADIUS_POINT * STICKY_RELEASE
  }

  if (prev.feature === 'edge' && prev.edgeId) {
    if (prev.edgeId === 'bottomRim' || prev.edgeId === 'topRim') {
      const y = prev.edgeId === 'bottomRim' ? Y_BOTTOM : Y_TOP
      const { dist } = closestOnRim(probe, y)
      return dist <= SNAP_RADIUS_EDGE * STICKY_RELEASE
    }
    const angleMap: Record<string, number> = {
      vert0: 0,
      vert90: Math.PI / 2,
      vert180: Math.PI,
      vert270: (3 * Math.PI) / 2,
    }
    const a = angleMap[prev.edgeId]
    if (a === undefined) return false
    const { dist } = closestOnVertical(probe, a)
    return dist <= SNAP_RADIUS_EDGE * STICKY_RELEASE
  }

  if (prev.feature === 'face' && prev.faceId) {
    const y = prev.faceId === 'bottomCap' ? Y_BOTTOM : Y_TOP
    const planar = Math.abs(probe.y - y)
    const inDisk = probe.x * probe.x + probe.z * probe.z <= R * R + 1e-4
    if (planar <= SNAP_RADIUS_FACE * STICKY_RELEASE && inDisk) return true
    return screenOverCapDisc(camera, screen.rect, screen.clientX, screen.clientY, y)
  }

  return false
}

function refreshStickyPoint(
  prev: SnapHoverState,
  probe: THREE.Vector3,
): SnapHoverState {
  if (prev.feature === 'point') {
    return { ...prev, point: prev.point.clone() }
  }
  if (prev.feature === 'edge' && prev.edgeId) {
    if (prev.edgeId === 'bottomRim' || prev.edgeId === 'topRim') {
      const y = prev.edgeId === 'bottomRim' ? Y_BOTTOM : Y_TOP
      const { point } = closestOnRim(probe, y)
      return { ...prev, point }
    }
    const angleMap: Record<string, number> = {
      vert0: 0,
      vert90: Math.PI / 2,
      vert180: Math.PI,
      vert270: (3 * Math.PI) / 2,
    }
    const { point } = closestOnVertical(probe, angleMap[prev.edgeId])
    return { ...prev, point }
  }
  if (prev.feature === 'face' && prev.faceId) {
    const y = prev.faceId === 'bottomCap' ? Y_BOTTOM : Y_TOP
    const { point } = closestOnCap(probe, y)
    return { ...prev, point }
  }
  return { ...prev, point: probe.clone() }
}

export function resolveCylinderSnap(
  ray: THREE.Ray,
  rawHit: THREE.Vector3,
  pointCandidates: THREE.Vector3[],
  camera?: THREE.Camera,
  screen?: { clientX: number; clientY: number; rect: DOMRect },
  prev?: SnapHoverState | null,
): SnapHoverState {
  const probe =
    camera && screen ? buildSnapProbe(ray, rawHit, camera, screen) : rawHit.clone()

  const candidates: Candidate[] = []

  for (const c of pointCandidates) {
    const d = c.distanceTo(probe)
    if (d <= SNAP_RADIUS_POINT) {
      candidates.push({ kind: 'point', point: c.clone(), dist: d })
    }
  }

  if (camera && screen) {
    for (const { y } of CAP_CENTERS) {
      const center = _v.set(0, y, 0)
      const sd = screenDistToWorld(camera, screen.rect, screen.clientX, screen.clientY, center)
      if (sd <= SNAP_CENTER_SCREEN_PX) {
        candidates.push({ kind: 'point', point: center.clone(), dist: sd * 0.001 })
      }
      const d3 = center.distanceTo(probe)
      if (d3 <= SNAP_RADIUS_POINT) {
        candidates.push({ kind: 'point', point: center.clone(), dist: d3 })
      }
    }
  }

  const rims: { id: SnapEdgeId; y: number }[] = [
    { id: 'bottomRim', y: Y_BOTTOM },
    { id: 'topRim', y: Y_TOP },
  ]
  for (const { id, y } of rims) {
    const { point, dist } = closestOnRim(probe, y)
    if (dist <= SNAP_RADIUS_EDGE) {
      candidates.push({ kind: 'edge', edgeId: id, point, dist })
    }
  }

  const verts: SnapEdgeId[] = ['vert0', 'vert90', 'vert180', 'vert270']
  const angles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]
  for (let i = 0; i < verts.length; i++) {
    const { point, dist } = closestOnVertical(probe, angles[i])
    if (dist <= SNAP_RADIUS_EDGE) {
      candidates.push({ kind: 'edge', edgeId: verts[i], point, dist })
    }
  }

  const caps: { id: SnapFaceId; y: number }[] = [
    { id: 'bottomCap', y: Y_BOTTOM },
    { id: 'topCap', y: Y_TOP },
  ]
  for (const { id, y } of caps) {
    const { point, dist } = closestOnCap(probe, y)
    const planar = Math.abs(probe.y - y)
    const inDisk = probe.x * probe.x + probe.z * probe.z <= R * R + 1e-4
    if (planar <= SNAP_RADIUS_FACE && inDisk) {
      candidates.push({ kind: 'face', faceId: id, point, dist: planar })
    } else if (dist <= SNAP_RADIUS_FACE * 1.35) {
      candidates.push({ kind: 'face', faceId: id, point, dist })
    }
  }

  if (camera && screen) {
    for (const { id, y } of caps) {
      if (!screenOverCapDisc(camera, screen.rect, screen.clientX, screen.clientY, y)) {
        continue
      }
      const capHit = raycastCapDisc(ray, y, R, false)
      if (!capHit) continue
      const planar = Math.abs(probe.y - y)
      const already = candidates.some(
        (c) => c.kind === 'face' && c.faceId === id && c.dist < SNAP_RADIUS_FACE,
      )
      if (!already) {
        candidates.push({
          kind: 'face',
          faceId: id,
          point: capHit,
          dist: planar + 0.02,
        })
      }
    }
  }

  const best = pickBest(candidates)

  if (prev && camera && screen && stickyStillValid(prev, probe, camera, screen)) {
    if (
      best?.feature === 'point' &&
      prev.feature !== 'point' &&
      CAP_CENTERS.some(({ y }) => {
        const center = _v.set(0, y, 0)
        return (
          screenDistToWorld(camera, screen.rect, screen.clientX, screen.clientY, center) <=
          SNAP_CENTER_SCREEN_PX
        )
      })
    ) {
      return best
    }
    return refreshStickyPoint(prev, probe)
  }

  if (!best) {
    return { snapped: false, feature: 'none', point: probe.clone() }
  }
  return best
}

/** @deprecated 使用 resolveCylinderSnap */
export function snapWorldPoint(
  candidates: THREE.Vector3[],
  hit: THREE.Vector3,
): { point: THREE.Vector3; snapped: boolean } {
  let best = hit.clone()
  let snapped = false
  let bestD = Infinity
  for (const c of candidates) {
    const d = c.distanceTo(hit)
    if (d < bestD) {
      bestD = d
      best = c.clone()
    }
  }
  if (bestD <= SNAP_RADIUS_POINT) {
    snapped = true
    return { point: best, snapped }
  }
  return { point: hit.clone(), snapped: false }
}
