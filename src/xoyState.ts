import * as THREE from 'three'

export type PointId = 'O' | 'Px' | 'Pxy'

/** sequential：首次须 O→Px→Pxy；free：默认 0.00 参与；freeOrder：任意顺序激活，未激活不参与，渐进预览 */
export type BuildMode = 'sequential' | 'free' | 'freeOrder'

/**
 * 全局显示模式（两种均支持键盘改数 + 画布选点）：
 * - allMarks：显示所有已建点标记
 * - originOnly：仅显示原点标记（Px/Pxy 已建但不显示）
 */
export type PointDisplayMode = 'allMarks' | 'originOnly'

/** persistent：已建点与原点连线（原 All points 模式）；pickOnly：仅选点过程中显示 */
export type AuxLineMode = 'persistent' | 'pickOnly'

export type AuxLineStyle = 'whiteDashed' | 'whiteSolid' | 'purpleSolid'

export type PointData = {
  defined: boolean
  value: THREE.Vector3 | null
}

export type XoyState = {
  points: Record<PointId, PointData>
  pointDisplayMode: PointDisplayMode
  auxLineMode: AuxLineMode
  auxLineStyle: AuxLineStyle
  buildMode: BuildMode
  /** 自由模式：用户已改动过任一坐标后，用默认 0 + 已填值参与建系预览 */
  freeCalcActive: boolean
  picking: PointId | null
  hoverPreview: THREE.Vector3 | null
  initialOrderComplete: boolean
  confirmed: boolean
}

export const EMPTY_POINT: PointData = {
  defined: false,
  value: null,
}

export function initialXoyState(): XoyState {
  return {
    points: {
      O: { ...EMPTY_POINT },
      Px: { ...EMPTY_POINT },
      Pxy: { ...EMPTY_POINT },
    },
    pointDisplayMode: 'allMarks',
    auxLineMode: 'persistent',
    auxLineStyle: 'whiteDashed',
    buildMode: 'sequential',
    freeCalcActive: false,
    picking: null,
    hoverPreview: null,
    initialOrderComplete: false,
    confirmed: false,
  }
}

export type XoyAction =
  | { type: 'START_PICK'; id: PointId }
  | { type: 'SET_HOVER'; v: THREE.Vector3 | null }
  | { type: 'COMMIT_PICK'; v: THREE.Vector3 }
  | { type: 'CANCEL_PICK' }
  | { type: 'SET_COORDS'; id: PointId; v: THREE.Vector3 }
  | { type: 'SET_BUILD_MODE'; mode: BuildMode }
  | { type: 'SET_POINT_DISPLAY_MODE'; mode: PointDisplayMode }
  | { type: 'SET_AUX_LINE_MODE'; mode: AuxLineMode }
  | { type: 'SET_AUX_LINE_STYLE'; style: AuxLineStyle }
  | { type: 'CYCLE_AUX_LINE_STYLE' }
  | { type: 'CONFIRM' }
  | { type: 'RESET' }

/** 是否在画布上绘制该点的已建标记（Confirm 后仅保留原点） */
export function shouldShowPointMarker(s: XoyState, id: PointId): boolean {
  if (!s.points[id].defined) return false
  if (s.confirmed) return id === 'O'
  if (id === 'O') return true
  return s.pointDisplayMode === 'allMarks'
}

/** 是否可编辑坐标或在画布上选点 */
export function canModifyPoint(s: XoyState, id: PointId): boolean {
  if (s.confirmed) return false
  if (s.buildMode === 'free' || s.buildMode === 'freeOrder') return true
  if (s.points[id].defined) return true
  if (s.initialOrderComplete) return true
  if (id === 'O') return true
  if (id === 'Px') return s.points.O.defined
  if (id === 'Pxy') return s.points.O.defined && s.points.Px.defined
  return false
}

/** @deprecated 使用 canModifyPoint */
export function canPickPoint(s: XoyState, id: PointId): boolean {
  return canModifyPoint(s, id)
}

/** @deprecated 使用 canModifyPoint */
export function canEditPoint(s: XoyState, id: PointId): boolean {
  return canModifyPoint(s, id)
}

function refreshInitialOrderFlag(s: XoyState): boolean {
  const { O, Px, Pxy } = s.points
  return O.defined && Px.defined && Pxy.defined
}

/** 顺序模式首次建系：当前点落定后应自动进入的下一选点 */
function sequentialAutoPickTarget(
  state: XoyState,
  committedId: PointId,
): PointId | null {
  if (state.buildMode !== 'sequential' || state.initialOrderComplete) return null
  if (committedId === 'O') return 'Px'
  if (committedId === 'Px') return 'Pxy'
  return null
}

function withFreeEngaged(state: XoyState): XoyState {
  if (state.buildMode !== 'free') return state
  if (state.freeCalcActive) return state
  return { ...state, freeCalcActive: true }
}

export function xoyReducer(state: XoyState, action: XoyAction): XoyState {
  if (state.confirmed && action.type !== 'RESET') {
    return state
  }

  switch (action.type) {
    case 'START_PICK': {
      if (!canModifyPoint(state, action.id)) return state
      return { ...state, picking: action.id, hoverPreview: null }
    }
    case 'SET_HOVER': {
      const v = action.v
      const cur = state.hoverPreview
      if (v === null && cur === null) return state
      if (v && cur && v.distanceTo(cur) < 1e-4) return state
      return { ...state, hoverPreview: v }
    }
    case 'CANCEL_PICK': {
      return { ...state, picking: null, hoverPreview: null }
    }
    case 'COMMIT_PICK': {
      if (!state.picking) return state
      return commitPoint(state, state.picking, action.v)
    }
    case 'SET_COORDS': {
      return commitPoint(state, action.id, action.v)
    }
    case 'SET_BUILD_MODE': {
      return {
        ...state,
        buildMode: action.mode,
        freeCalcActive: false,
        picking: null,
        hoverPreview: null,
      }
    }
    case 'SET_POINT_DISPLAY_MODE': {
      if (state.pointDisplayMode === action.mode) return state
      return {
        ...state,
        pointDisplayMode: action.mode,
        picking: null,
        hoverPreview: null,
      }
    }
    case 'SET_AUX_LINE_MODE': {
      if (state.auxLineMode === action.mode) return state
      return { ...state, auxLineMode: action.mode }
    }
    case 'SET_AUX_LINE_STYLE': {
      if (state.auxLineStyle === action.style) return state
      return { ...state, auxLineStyle: action.style }
    }
    case 'CYCLE_AUX_LINE_STYLE': {
      const order: AuxLineStyle[] = ['whiteDashed', 'whiteSolid', 'purpleSolid']
      const i = order.indexOf(state.auxLineStyle)
      return { ...state, auxLineStyle: order[(i + 1) % order.length] }
    }
    case 'CONFIRM': {
      return { ...state, confirmed: true, picking: null, hoverPreview: null }
    }
    case 'RESET': {
      return {
        ...initialXoyState(),
        buildMode: state.buildMode,
        pointDisplayMode: state.pointDisplayMode,
        auxLineMode: state.auxLineMode,
        auxLineStyle: state.auxLineStyle,
      }
    }
    default:
      return state
  }
}

function commitPoint(state: XoyState, id: PointId, v: THREE.Vector3): XoyState {
  const autoAdvance = state.buildMode === 'sequential' && !state.initialOrderComplete

  let next: XoyState = {
    ...state,
    points: { ...state.points },
    picking: null,
    hoverPreview: null,
  }

  next.points[id] = {
    defined: true,
    value: v.clone(),
  }

  next = withFreeEngaged(next)
  next.initialOrderComplete = next.initialOrderComplete || refreshInitialOrderFlag(next)

  if (autoAdvance) {
    const target = sequentialAutoPickTarget(state, id)
    if (target && canModifyPoint(next, target)) {
      next = { ...next, picking: target, hoverPreview: null }
    }
  }

  return next
}
