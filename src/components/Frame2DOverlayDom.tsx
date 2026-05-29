import { useRef, useLayoutEffect, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { computeFrame } from '../mathFrame'
import type { PointId, XoyState } from '../xoyState'
import { shouldShowPointMarker } from '../xoyState'
import {
  effectivePoint,
  evaluateProgressivePreview,
  mergePointsForPreview,
} from '../frameStatus'
import { SNAP_PURPLE, type SnapEdgeId, type SnapHoverState } from '../snap'
import type { SnapHoverRef } from '../snapHoverRef'
import { computeOriginAuxSegments, getOriginAuxLineAppearance } from '../originAuxLines'
import {
  AXIS_LEN,
  ORIGIN_DOT_R,
  CAP_DOT_R,
  PICK_HOVER_FILL,
  PICK_HOVER_R,
  PICK_HOVER_STROKE,
  PICK_HOVER_STROKE_W,
  PICK_SNAP_INNER_R,
  PICK_SNAP_RING_R,
  PICK_SNAP_RING_STROKE,
  PICK_SNAP_RING_STROKE_OPACITY,
  PICK_SNAP_RING_STROKE_W,
  STROKE_AXIS_MAIN,
  COMMITTED_FILL,
  COMMITTED_STROKE,
  COMMITTED_STROKE_OPACITY,
  COMMITTED_DOT_R,
  COMMITTED_DOT_R_ORIGIN,
  COMMITTED_DOT_STROKE_W,
  COMMITTED_DOT_STROKE_W_ORIGIN,
} from '../constants'

const COL = { x: '#ef4444', y: '#22c55e', z: '#3b82f6' }
const EPS = 1e-5

export type R3fViewSync = MutableRefObject<{
  camera: THREE.Camera | null
  width: number
  height: number
}>

function project(v: THREE.Vector3, camera: THREE.Camera, w: number, h: number): [number, number] {
  const p = v.clone().project(camera)
  return [(p.x * 0.5 + 0.5) * w, (-p.y * 0.5 + 0.5) * h]
}

function visible(world: THREE.Vector3, camera: THREE.Camera): boolean {
  const p = world.clone().project(camera)
  return p.z >= -1 && p.z <= 1
}

function setLine(
  el: SVGLineElement | null,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  show: boolean,
  stroke: string,
  width: number,
  dash: string | undefined,
  opacity: number,
) {
  if (!el) return
  if (!show || !Number.isFinite(x1)) {
    el.style.display = 'none'
    return
  }
  el.style.display = ''
  el.setAttribute('x1', String(x1))
  el.setAttribute('y1', String(y1))
  el.setAttribute('x2', String(x2))
  el.setAttribute('y2', String(y2))
  el.setAttribute('stroke', stroke)
  el.setAttribute('stroke-width', String(width))
  if (dash) el.setAttribute('stroke-dasharray', dash)
  else el.removeAttribute('stroke-dasharray')
  el.setAttribute('opacity', String(opacity))
}

function setCircle(
  el: SVGCircleElement | null,
  cx: number,
  cy: number,
  r: number,
  show: boolean,
  fill: string,
  stroke: string,
  strokeW: number,
  opacity: number,
  dash?: string,
) {
  if (!el) return
  if (!show) {
    el.style.display = 'none'
    return
  }
  el.style.display = ''
  el.setAttribute('cx', String(cx))
  el.setAttribute('cy', String(cy))
  el.setAttribute('r', String(r))
  el.setAttribute('fill', fill)
  if (strokeW <= 0) {
    el.setAttribute('stroke', 'none')
  } else {
    el.setAttribute('stroke', stroke)
    el.setAttribute('stroke-width', String(strokeW))
  }
  el.setAttribute('opacity', String(opacity))
  if (dash) el.setAttribute('stroke-dasharray', dash)
  else el.removeAttribute('stroke-dasharray')
}

function setCommittedCircle(
  el: SVGCircleElement | null,
  cx: number,
  cy: number,
  fillR: number,
  strokeW: number,
  show: boolean,
) {
  if (!el) return
  if (!show) {
    el.style.display = 'none'
    return
  }
  el.style.display = ''
  el.setAttribute('cx', String(cx))
  el.setAttribute('cy', String(cy))
  el.setAttribute('r', String(fillR))
  el.setAttribute('fill', COMMITTED_FILL)
  el.setAttribute('stroke', COMMITTED_STROKE)
  el.setAttribute('stroke-width', String(strokeW))
  el.setAttribute('stroke-opacity', String(COMMITTED_STROKE_OPACITY))
  el.setAttribute('opacity', '1')
  el.removeAttribute('stroke-dasharray')
}

/** XOY 平面：沿 X/Y 轴方向的方形（边长 = 2 * halfSize） */
function planePathD(
  O: THREE.Vector3,
  X: THREE.Vector3,
  Y: THREE.Vector3,
  halfSize: number,
  camera: THREE.Camera,
  w: number,
  h: number,
): string {
  const x = X.clone()
  const y = Y.clone()
  const corners = [
    O.clone().addScaledVector(x, halfSize).addScaledVector(y, halfSize),
    O.clone().addScaledVector(x, halfSize).addScaledVector(y, -halfSize),
    O.clone().addScaledVector(x, -halfSize).addScaledVector(y, -halfSize),
    O.clone().addScaledVector(x, -halfSize).addScaledVector(y, halfSize),
  ]
  let d = ''
  for (let i = 0; i < corners.length; i++) {
    const [sx, sy] = project(corners[i], camera, w, h)
    d += i === 0 ? `M ${sx} ${sy}` : ` L ${sx} ${sy}`
  }
  return `${d} Z`
}

const CYL_R = 1
const Y_BOTTOM = -1
const Y_TOP = 1

function capDiscPathD(
  yCap: number,
  camera: THREE.Camera,
  w: number,
  h: number,
  segs = 48,
): string {
  let d = ''
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2
    const pt = new THREE.Vector3(Math.cos(a) * CYL_R, yCap, Math.sin(a) * CYL_R)
    const [x, y] = project(pt, camera, w, h)
    d += i === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`
  }
  return `${d} Z`
}

function verticalEdgeWorld(angle: number, t0: number, t1: number): [THREE.Vector3, THREE.Vector3] {
  const x = Math.cos(angle) * CYL_R
  const z = Math.sin(angle) * CYL_R
  return [
    new THREE.Vector3(x, t0, z),
    new THREE.Vector3(x, t1, z),
  ]
}

function hideSnapHighlight(g: SVGGElement) {
  const face = g.querySelector('[data-ov="snap-face"]') as SVGPathElement | null
  const rim = g.querySelector('[data-ov="snap-edge-rim"]') as SVGPathElement | null
  const vert = g.querySelector('[data-ov="snap-edge-vert"]') as SVGLineElement | null
  if (face) face.style.display = 'none'
  if (rim) rim.style.display = 'none'
  if (vert) vert.style.display = 'none'
}

function drawSnapPurpleHighlight(
  g: SVGGElement,
  snap: SnapHoverState,
  camera: THREE.Camera,
  w: number,
  h: number,
) {
  const face = g.querySelector('[data-ov="snap-face"]') as SVGPathElement | null
  const rim = g.querySelector('[data-ov="snap-edge-rim"]') as SVGPathElement | null
  const vert = g.querySelector('[data-ov="snap-edge-vert"]') as SVGLineElement | null
  hideSnapHighlight(g)

  if (!snap.snapped || snap.feature === 'none' || snap.feature === 'point') return

  if (snap.feature === 'face' && snap.faceId && face) {
    const yCap = snap.faceId === 'bottomCap' ? Y_BOTTOM : Y_TOP
    face.style.display = ''
    face.setAttribute('d', capDiscPathD(yCap, camera, w, h))
    face.setAttribute('fill', SNAP_PURPLE.faceFill)
    face.setAttribute('stroke', SNAP_PURPLE.faceStroke)
    face.setAttribute('stroke-linecap', 'round')
    face.setAttribute('stroke-linejoin', 'round')
    face.setAttribute('stroke-width', '1.5')
    return
  }

  if (snap.feature === 'edge' && snap.edgeId) {
    if (snap.edgeId === 'bottomRim' || snap.edgeId === 'topRim') {
      if (!rim) return
      const yCap = snap.edgeId === 'bottomRim' ? Y_BOTTOM : Y_TOP
      rim.style.display = ''
      rim.setAttribute('d', capDiscPathD(yCap, camera, w, h))
      rim.setAttribute('fill', 'none')
      rim.setAttribute('stroke', SNAP_PURPLE.edgeStroke)
      rim.setAttribute('stroke-width', '1.5')
      return
    }
    if (!vert) return
    const angleMap: Record<Exclude<SnapEdgeId, 'bottomRim' | 'topRim'>, number> = {
      vert0: 0,
      vert90: Math.PI / 2,
      vert180: Math.PI,
      vert270: (3 * Math.PI) / 2,
    }
    const a = angleMap[snap.edgeId as keyof typeof angleMap]
    const [a0, a1] = verticalEdgeWorld(a, Y_BOTTOM, Y_TOP)
    const [x1, y1] = project(a0, camera, w, h)
    const [x2, y2] = project(a1, camera, w, h)
    vert.style.display = ''
    vert.setAttribute('x1', String(x1))
    vert.setAttribute('y1', String(y1))
    vert.setAttribute('x2', String(x2))
    vert.setAttribute('y2', String(y2))
    vert.setAttribute('stroke', SNAP_PURPLE.edgeStroke)
    vert.setAttribute('stroke-width', '1.5')
    vert.setAttribute('stroke-linecap', 'round')
  }
}

function drawOverlay(
  g: SVGGElement,
  xoy: XoyState,
  snapHoverRef: SnapHoverRef,
  camera: THREE.Camera,
  w: number,
  h: number,
) {
  const line = (sel: string) => g.querySelector(sel) as SVGLineElement | null
  const circ = (sel: string) => g.querySelector(sel) as SVGCircleElement | null
  const plane = g.querySelector('[data-ov="plane"]') as SVGPathElement | null

  const $ = (sel: string) => line(sel)
  const $c = (sel: string) => circ(sel)

  const drawSeg = (
    sel: string,
    a: THREE.Vector3,
    b: THREE.Vector3,
    col: string,
    width: number,
    dash: string | undefined,
    op: number,
  ) => {
    const [x1, y1] = project(a, camera, w, h)
    const [x2, y2] = project(b, camera, w, h)
    setLine($(sel), x1, y1, x2, y2, true, col, width, dash, op)
  }

  const hideSeg = (sel: string) => setLine($(sel), 0, 0, 0, 0, false, '#000', 1, undefined, 1)

  const drawDot = (
    sel: string,
    p: THREE.Vector3,
    r: number,
    fill: string,
    str: string,
    sw: number,
    op: number,
    dash?: string,
  ) => {
    if (!visible(p, camera)) {
      setCircle($c(sel), 0, 0, 0, false, fill, str, sw, op, dash)
      return
    }
    const [cx, cy] = project(p, camera, w, h)
    setCircle($c(sel), cx, cy, r, true, fill, str, sw, op, dash)
  }

  const hideDot = (sel: string) => setCircle($c(sel), 0, 0, 0, false, '#fff', '#000', 0, 1)

  const hideOriginAuxLines = () => {
    hideSeg('[data-ov="aux-px"]')
    hideSeg('[data-ov="aux-pxy"]')
  }

  const drawCommittedPts = (hideId: PointId | null) => {
    const ids: PointId[] = ['O', 'Px', 'Pxy']
    for (const id of ids) {
      const sel = `[data-ov="pt-${id}"]`
      const pt = xoy.points[id]
      const el = $c(sel)
      if (
        !pt.defined ||
        !pt.value ||
        id === hideId ||
        !shouldShowPointMarker(xoy, id)
      ) {
        if (el) el.style.display = 'none'
        continue
      }
      if (!visible(pt.value, camera)) {
        if (el) el.style.display = 'none'
        continue
      }
      const isOrigin = id === 'O'
      const fillR = isOrigin ? COMMITTED_DOT_R_ORIGIN : COMMITTED_DOT_R
      const strokeW = isOrigin ? COMMITTED_DOT_STROKE_W_ORIGIN : COMMITTED_DOT_STROKE_W
      const [cx, cy] = project(pt.value, camera, w, h)
      setCommittedCircle(el, cx, cy, fillR, strokeW, true)
    }
  }

  const hidePickHoverDot = () => {
    const inner = $c('[data-ov="hover"]')
    const ring = $c('[data-ov="hover-ring"]')
    if (inner) inner.style.display = 'none'
    if (ring) ring.style.display = 'none'
  }

  /** 选点跟随：12px 白心青描边；snap 到特殊点为 16px 双环 */
  const drawPickHoverDot = (p: THREE.Vector3, snapToPoint: boolean) => {
    const inner = $c('[data-ov="hover"]')
    const ring = $c('[data-ov="hover-ring"]')
    if (!inner) return
    if (!visible(p, camera)) {
      hidePickHoverDot()
      return
    }
    const [cx, cy] = project(p, camera, w, h)
    const cxS = String(cx)
    const cyS = String(cy)

    if (snapToPoint && ring) {
      ring.style.display = ''
      ring.setAttribute('cx', cxS)
      ring.setAttribute('cy', cyS)
      ring.setAttribute('r', String(PICK_SNAP_RING_R))
      ring.setAttribute('fill', 'none')
      ring.setAttribute('stroke', PICK_SNAP_RING_STROKE)
      ring.setAttribute('stroke-width', String(PICK_SNAP_RING_STROKE_W))
      ring.setAttribute('stroke-opacity', String(PICK_SNAP_RING_STROKE_OPACITY))
      ring.setAttribute('stroke-linecap', 'round')
      ring.removeAttribute('stroke-dasharray')

      inner.style.display = ''
      inner.setAttribute('cx', cxS)
      inner.setAttribute('cy', cyS)
      inner.setAttribute('r', String(PICK_SNAP_INNER_R))
      inner.setAttribute('fill', PICK_HOVER_FILL)
      inner.setAttribute('stroke', 'none')
      inner.removeAttribute('stroke-width')
      inner.removeAttribute('stroke-opacity')
    } else {
      if (ring) ring.style.display = 'none'
      inner.style.display = ''
      inner.setAttribute('cx', cxS)
      inner.setAttribute('cy', cyS)
      inner.setAttribute('r', String(PICK_HOVER_R))
      inner.setAttribute('fill', PICK_HOVER_FILL)
      inner.setAttribute('stroke', PICK_HOVER_STROKE)
      inner.setAttribute('stroke-width', String(PICK_HOVER_STROKE_W))
      inner.setAttribute('stroke-opacity', '1')
      inner.setAttribute('stroke-linecap', 'round')
      inner.removeAttribute('stroke-dasharray')
    }
    inner.setAttribute('opacity', '1')
  }

  /** 面/棱紫色高亮在下层，选点圆点始终在最上层 */
  const drawPickSnapUi = () => {
    if (!picking || !hover) return
    drawSnapPurpleHighlight(g, snap, camera, w, h)
    drawPickHoverDot(hover, snap.feature === 'point')
  }

  const snap = snapHoverRef.current

  const { O, Px, Pxy } = xoy.points
  const { picking, hoverPreview: hover, buildMode, freeCalcActive } = xoy
  const isFreeDefault = buildMode === 'free'
  const progressiveOnly = buildMode === 'sequential' || buildMode === 'freeOrder'

  const drawOriginAuxLines = () => {
    hideOriginAuxLines()
    const app = getOriginAuxLineAppearance(xoy.auxLineStyle)
    for (const seg of computeOriginAuxSegments(xoy)) {
      drawSeg(
        seg.sel,
        seg.from,
        seg.to,
        app.stroke,
        app.width,
        app.dash,
        app.opacity,
      )
    }
  }

  const hidePreviewLines = () => {
    hideSeg('[data-ov="pxDash"]')
    hideSeg('[data-ov="pyDash"]')
    hideSeg('[data-ov="pzDash"]')
  }

  if (plane) {
    plane.style.display = 'none'
    plane.setAttribute('d', '')
  }

  hidePreviewLines()
  hidePickHoverDot()
  hideSnapHighlight(g)
  drawCommittedPts(picking)
  drawOriginAuxLines()

  if (isFreeDefault && !freeCalcActive) {
    hideDot('[data-ov="origin"]')
    hideSeg('[data-ov="x"]')
    hideSeg('[data-ov="y"]')
    hideSeg('[data-ov="z"]')
    hideDot('[data-ov="xCap"]')
    hideDot('[data-ov="yCap"]')
    hideDot('[data-ov="zCap"]')
    drawPickSnapUi()
    return
  }

  if (progressiveOnly) {
    const merged = mergePointsForPreview(xoy.points, picking, hover)
    if (!merged.O) {
      hideDot('[data-ov="origin"]')
      hideSeg('[data-ov="x"]')
      hideSeg('[data-ov="y"]')
      hideSeg('[data-ov="z"]')
      hideDot('[data-ov="xCap"]')
      hideDot('[data-ov="yCap"]')
      hideDot('[data-ov="zCap"]')
      drawPickSnapUi()
      return
    }

    const preview = evaluateProgressivePreview(merged)
    const o = merged.O

    drawPickSnapUi()

    drawDot('[data-ov="origin"]', o, ORIGIN_DOT_R, '#ffffff', '#334155', 2.2, 1)

    if (preview.kind === 'x_only' || preview.kind === 'full') {
      const xEnd = o.clone().add(
        (preview.kind === 'full' ? preview.frame.X : preview.pxDir).clone().multiplyScalar(AXIS_LEN),
      )
      drawSeg('[data-ov="x"]', o, xEnd, COL.x, STROKE_AXIS_MAIN, undefined, 1)
      drawDot('[data-ov="xCap"]', xEnd, CAP_DOT_R, COL.x, COL.x, 0, 1)
    } else {
      hideSeg('[data-ov="x"]')
      hideDot('[data-ov="xCap"]')
    }

    if (preview.kind === 'full') {
      const { frame } = preview
      const yEnd = o.clone().add(frame.Y.clone().multiplyScalar(AXIS_LEN))
      const zEnd = o.clone().add(frame.Z.clone().multiplyScalar(AXIS_LEN))
      drawSeg('[data-ov="y"]', o, yEnd, COL.y, STROKE_AXIS_MAIN, undefined, 1)
      drawSeg('[data-ov="z"]', o, zEnd, COL.z, STROKE_AXIS_MAIN, undefined, 1)
      drawDot('[data-ov="yCap"]', yEnd, CAP_DOT_R, COL.y, COL.y, 0, 1)
      drawDot('[data-ov="zCap"]', zEnd, CAP_DOT_R, COL.z, COL.z, 0, 1)
      if (plane) {
        const dPath = planePathD(o, frame.X, frame.Y, AXIS_LEN * 0.88, camera, w, h)
        plane.style.display = ''
        plane.setAttribute('d', dPath)
        plane.setAttribute('fill', 'rgba(191,219,254,0.22)')
        plane.setAttribute('stroke', 'rgba(59,130,246,0.28)')
        plane.setAttribute('stroke-width', '1.2')
        plane.removeAttribute('stroke-dasharray')
      }
    } else {
      hideSeg('[data-ov="y"]')
      hideSeg('[data-ov="z"]')
      hideDot('[data-ov="yCap"]')
      hideDot('[data-ov="zCap"]')
    }

    return
  }

  let o: THREE.Vector3
  let pxV: THREE.Vector3
  let pxyV: THREE.Vector3
  let pxCoincident = false
  let pxDir: THREE.Vector3 | null = null
  let constructed: ReturnType<typeof computeFrame> | null = null
  let showFull = false
  let xEnd: THREE.Vector3 | null = null

  o = effectivePoint(O, buildMode)
  pxV = effectivePoint(Px, buildMode)
  pxyV = effectivePoint(Pxy, buildMode)
  pxCoincident = pxV.distanceTo(o) < EPS
  const pxDirRaw = new THREE.Vector3().subVectors(pxV, o)
  pxDir = pxDirRaw.lengthSq() > EPS * EPS ? pxDirRaw.clone().normalize() : null
  constructed = !pxCoincident ? computeFrame(o, pxV, pxyV) : null
  showFull = constructed !== null && constructed.ok
  xEnd = pxDir ? o.clone().add(pxDir.clone().multiplyScalar(AXIS_LEN)) : null

  drawDot('[data-ov="origin"]', o, ORIGIN_DOT_R, '#ffffff', '#334155', 2.2, 1)

  drawPickSnapUi()

  if (pxDir && !pxCoincident && xEnd) {
    drawSeg('[data-ov="x"]', o, xEnd, COL.x, STROKE_AXIS_MAIN, undefined, 1)
    drawDot('[data-ov="xCap"]', xEnd, CAP_DOT_R, COL.x, COL.x, 0, 1)
  } else {
    hideSeg('[data-ov="x"]')
    hideDot('[data-ov="xCap"]')
  }

  if (showFull && constructed && constructed.ok) {
    const yEnd = o.clone().add(constructed.Y.clone().multiplyScalar(AXIS_LEN))
    const zEnd = o.clone().add(constructed.Z.clone().multiplyScalar(AXIS_LEN))
    drawSeg('[data-ov="y"]', o, yEnd, COL.y, STROKE_AXIS_MAIN, undefined, 1)
    drawSeg('[data-ov="z"]', o, zEnd, COL.z, STROKE_AXIS_MAIN, undefined, 1)
    drawDot('[data-ov="yCap"]', yEnd, CAP_DOT_R, COL.y, COL.y, 0, 1)
    drawDot('[data-ov="zCap"]', zEnd, CAP_DOT_R, COL.z, COL.z, 0, 1)
    if (plane) {
      const dPath = planePathD(o, constructed.X, constructed.Y, AXIS_LEN * 0.88, camera, w, h)
      plane.style.display = ''
      plane.setAttribute('d', dPath)
      plane.setAttribute('fill', 'rgba(191,219,254,0.22)')
      plane.setAttribute('stroke', 'rgba(59,130,246,0.28)')
      plane.setAttribute('stroke-width', '1.2')
      plane.removeAttribute('stroke-dasharray')
    }
  } else {
    hideSeg('[data-ov="y"]')
    hideSeg('[data-ov="z"]')
    hideDot('[data-ov="yCap"]')
    hideDot('[data-ov="zCap"]')
  }
}

type Props = {
  xoy: XoyState
  snapHoverRef: SnapHoverRef
  viewSyncRef: R3fViewSync
  width: number
  height: number
}

/** 必须放在 <Canvas> 外由 react-dom 渲染，否则 <line>/<circle> 会被 R3F 当成 THREE 对象 */
export function Frame2DOverlayDom({ xoy, snapHoverRef, viewSyncRef, width, height }: Props) {
  const gRef = useRef<SVGGElement>(null)
  const xoyRef = useRef(xoy)
  xoyRef.current = xoy

  useLayoutEffect(() => {
    let raf = 0
    const step = () => {
      try {
        const { camera, width: cw, height: ch } = viewSyncRef.current
        const g = gRef.current
        const w = cw > 0 ? cw : width
        const h = ch > 0 ? ch : height
        if (camera && g && w > 0 && h > 0) {
          drawOverlay(g, xoyRef.current, snapHoverRef, camera, w, h)
        }
      } catch (e) {
        console.error('[Frame2DOverlayDom]', e)
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [snapHoverRef, viewSyncRef, width, height])

  const w = Math.max(1, width)
  const h = Math.max(1, height)

  return (
    <svg
      width={w}
      height={h}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        zIndex: 2,
        pointerEvents: 'none',
        overflow: 'visible',
      }}
    >
      <g ref={gRef}>
        <path data-ov="plane" />
        {/* 使用 svg 前缀避免与 R3F 若误解析时的冲突（理论上此文件不在 Canvas 内） */}
        <line data-ov="x" strokeLinecap="round" />
        <line data-ov="y" strokeLinecap="round" />
        <line data-ov="z" strokeLinecap="round" />
        <line data-ov="pxDash" strokeLinecap="round" />
        <line data-ov="pyDash" strokeLinecap="round" />
        <line data-ov="pzDash" strokeLinecap="round" />
        <line data-ov="aux-px" strokeLinecap="round" />
        <line data-ov="aux-pxy" strokeLinecap="round" />
        <circle data-ov="zCap" />
        <circle data-ov="yCap" />
        <circle data-ov="xCap" />
        <circle data-ov="origin" />
        <circle data-ov="pt-O" />
        <circle data-ov="pt-Px" />
        <circle data-ov="pt-Pxy" />
        <path data-ov="snap-face" style={{ display: 'none' }} />
        <path data-ov="snap-edge-rim" style={{ display: 'none' }} />
        <line data-ov="snap-edge-vert" strokeLinecap="round" style={{ display: 'none' }} />
        <circle data-ov="hover-ring" style={{ display: 'none' }} />
        <circle data-ov="hover" style={{ display: 'none' }} />
      </g>
    </svg>
  )
}
