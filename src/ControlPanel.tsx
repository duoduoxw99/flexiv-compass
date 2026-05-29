import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { XoyState, PointId, XoyAction, PointDisplayMode } from './xoyState'
import { AUX_LINE_STYLE_LABELS } from './originAuxLines'
import { canModifyPoint } from './xoyState'
import { evaluateGeometry, frameErrorMessage, showPlaceholderInputs } from './frameStatus'
import { CanvasPickHint } from './components/CanvasPickHint'

const fmt = (n: number) => n.toFixed(2)

/** 改数后停顿多久显示提示 */
const TYPE_PAUSE_MS = 750
/** 鼠标在数值区停留多久显示提示（需先 keyin 过） */
const HOVER_DWELL_MS = 500

type VecDraft = { x: string; y: string; z: string }

function displayFor(id: PointId, xoy: XoyState, draft?: VecDraft): VecDraft {
  if (draft) return draft
  if (xoy.picking === id && xoy.hoverPreview) {
    const v = xoy.hoverPreview
    return { x: fmt(v.x), y: fmt(v.y), z: fmt(v.z) }
  }
  const p = xoy.points[id]
  if (p.defined && p.value) {
    return { x: fmt(p.value.x), y: fmt(p.value.y), z: fmt(p.value.z) }
  }
  return { x: '0.00', y: '0.00', z: '0.00' }
}

function parseTri(x: string, y: string, z: string): THREE.Vector3 | null {
  const nx = Number(x)
  const ny = Number(y)
  const nz = Number(z)
  if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) return null
  return new THREE.Vector3(nx, ny, nz)
}

type Props = {
  xoy: XoyState
  dispatch: React.Dispatch<XoyAction>
}

const titles: Record<PointId, string> = {
  O: 'Origin O',
  Px: 'X-axis point Px',
  Pxy: 'XOY plane point Pxy',
}

const ORDER: PointId[] = ['O', 'Px', 'Pxy']

export function ControlPanel({ xoy, dispatch }: Props) {
  const [draft, setDraft] = useState<Partial<Record<PointId, VecDraft>>>({})
  const [hintRow, setHintRow] = useState<PointId | null>(null)

  const keyedInRef = useRef<Partial<Record<PointId, true>>>({})
  const pauseTimerRef = useRef<Partial<Record<PointId, ReturnType<typeof setTimeout>>>>({})
  const hoverTimerRef = useRef<Partial<Record<PointId, ReturnType<typeof setTimeout>>>>({})

  const geom = useMemo(
    () => evaluateGeometry(xoy.points, xoy.buildMode, xoy.freeCalcActive),
    [xoy.points, xoy.buildMode, xoy.freeCalcActive],
  )

  const showAllMarks = xoy.pointDisplayMode === 'allMarks'

  const clearRowTimers = useCallback((id: PointId) => {
    const p = pauseTimerRef.current[id]
    const h = hoverTimerRef.current[id]
    if (p) clearTimeout(p)
    if (h) clearTimeout(h)
    delete pauseTimerRef.current[id]
    delete hoverTimerRef.current[id]
  }, [])

  const hideHint = useCallback(
    (id?: PointId) => {
      if (id) {
        clearRowTimers(id)
        setHintRow((cur) => (cur === id ? null : cur))
      } else {
        for (const pid of ORDER) clearRowTimers(pid)
        setHintRow(null)
      }
    },
    [clearRowTimers],
  )

  const canShowHint = useCallback(
    (id: PointId) => {
      if (xoy.confirmed || !canModifyPoint(xoy, id)) return false
      return keyedInRef.current[id] === true
    },
    [xoy],
  )

  const showHint = useCallback(
    (id: PointId) => {
      if (!canShowHint(id)) return
      setHintRow(id)
    },
    [canShowHint],
  )

  /** 改数后短暂停顿时弹出 */
  const scheduleAfterKeyin = useCallback(
    (id: PointId) => {
      clearRowTimers(id)
      pauseTimerRef.current[id] = setTimeout(() => showHint(id), TYPE_PAUSE_MS)
    },
    [clearRowTimers, showHint],
  )

  const noteKeyin = useCallback(
    (id: PointId) => {
      if (xoy.confirmed || !canModifyPoint(xoy, id)) return
      keyedInRef.current[id] = true
      scheduleAfterKeyin(id)
    },
    [xoy.confirmed, xoy, scheduleAfterKeyin],
  )

  useEffect(() => {
    if (xoy.confirmed) hideHint()
  }, [xoy.confirmed, hideHint])

  useEffect(() => {
    return () => {
      for (const id of ORDER) clearRowTimers(id)
    }
  }, [clearRowTimers])

  const tryApplyCoords = (id: PointId, row: VecDraft) => {
    const v = parseTri(row.x, row.y, row.z)
    if (v) dispatch({ type: 'SET_COORDS', id, v })
  }

  const beginPick = (id: PointId) => {
    if (!canModifyPoint(xoy, id) || xoy.confirmed) return
    if (xoy.picking !== id) {
      hideHint()
      dispatch({ type: 'START_PICK', id })
      setDraft((prev) => {
        const next = { ...prev }
        delete next[id]
        return next
      })
    }
  }

  const handleFieldFocus = (id: PointId) => {
    if (xoy.confirmed || !canModifyPoint(xoy, id)) return
    beginPick(id)
    if (keyedInRef.current[id]) scheduleAfterKeyin(id)
  }

  const updateAxis = (id: PointId, axis: 'x' | 'y' | 'z', nextVal: string) => {
    const base = displayFor(id, xoy, draft[id])
    const row: VecDraft = {
      x: axis === 'x' ? nextVal : base.x,
      y: axis === 'y' ? nextVal : base.y,
      z: axis === 'z' ? nextVal : base.z,
    }
    setDraft((prev) => ({ ...prev, [id]: row }))
    tryApplyCoords(id, row)
    noteKeyin(id)
  }

  const onFieldsMouseEnter = (id: PointId) => {
    if (!keyedInRef.current[id]) return
    clearRowTimers(id)
    hoverTimerRef.current[id] = setTimeout(() => showHint(id), HOVER_DWELL_MS)
  }

  const onFieldsMouseLeave = (id: PointId) => {
    clearRowTimers(id)
    setHintRow((cur) => (cur === id ? null : cur))
  }

  const onDisplayModeChange = (mode: PointDisplayMode) => {
    dispatch({ type: 'SET_POINT_DISPLAY_MODE', mode })
    setDraft({})
  }

  return (
    <div className="panel">
      <div className="panel-head">
        <div className="panel-title">XOY · Three-point frame</div>

        <div className="aux-line-block">
          <div className="aux-line-block-title">Guide lines</div>
          <div className="aux-mode-switch" role="group" aria-label="Guide line mode">
            <button
              type="button"
              className={`aux-mode-btn ${xoy.auxLineMode === 'persistent' ? 'active' : ''}`}
              disabled={xoy.confirmed}
              onClick={() => dispatch({ type: 'SET_AUX_LINE_MODE', mode: 'persistent' })}
            >
              Persistent
            </button>
            <button
              type="button"
              className={`aux-mode-btn ${xoy.auxLineMode === 'pickOnly' ? 'active' : ''}`}
              disabled={xoy.confirmed}
              onClick={() => dispatch({ type: 'SET_AUX_LINE_MODE', mode: 'pickOnly' })}
            >
              While picking
            </button>
          </div>
          <button
            type="button"
            className="aux-style-cycle"
            disabled={xoy.confirmed}
            onClick={() => dispatch({ type: 'CYCLE_AUX_LINE_STYLE' })}
            title="Cycle guide line style"
          >
            <span className="aux-style-cycle-label">Line style</span>
            <span className="aux-style-cycle-value">
              {AUX_LINE_STYLE_LABELS[xoy.auxLineStyle]}
            </span>
          </button>
        </div>

        <div className="input-mode-switch" role="group" aria-label="Point markers">
          <button
            type="button"
            className={`input-mode-btn ${showAllMarks ? 'active' : ''}`}
            disabled={xoy.confirmed}
            onClick={() => onDisplayModeChange('allMarks')}
          >
            All points
          </button>
          <button
            type="button"
            className={`input-mode-btn ${!showAllMarks ? 'active' : ''}`}
            disabled={xoy.confirmed}
            onClick={() => onDisplayModeChange('originOnly')}
          >
            Origin only
          </button>
        </div>

        <div className="mode-switch" role="group" aria-label="Build mode">
          <button
            type="button"
            className={`mode-btn ${xoy.buildMode === 'sequential' ? 'active' : ''}`}
            disabled={xoy.confirmed}
            onClick={() => dispatch({ type: 'SET_BUILD_MODE', mode: 'sequential' })}
          >
            Sequential
          </button>
          <button
            type="button"
            className={`mode-btn ${xoy.buildMode === 'free' ? 'active' : ''}`}
            disabled={xoy.confirmed}
            onClick={() => dispatch({ type: 'SET_BUILD_MODE', mode: 'free' })}
          >
            Free
          </button>
          <button
            type="button"
            className={`mode-btn ${xoy.buildMode === 'freeOrder' ? 'active' : ''}`}
            disabled={xoy.confirmed}
            onClick={() => dispatch({ type: 'SET_BUILD_MODE', mode: 'freeOrder' })}
          >
            Free order
          </button>
        </div>

        {geom.kind === 'error' && !xoy.confirmed && (
          <div className="geom-error" role="alert">
            {frameErrorMessage(geom.reason)}
          </div>
        )}
      </div>
      <div className="panel-body">
        {ORDER.map((id) => {
          const meta = xoy.points[id]
          const modifiable = canModifyPoint(xoy, id)
          const inactive = !modifiable || xoy.confirmed
          const picking = xoy.picking === id
          const d = draft[id]
          const { x, y, z } = displayFor(id, xoy, d)
          const placeholder =
            showPlaceholderInputs(xoy.buildMode) &&
            !meta.defined &&
            !d &&
            xoy.picking !== id

          const field = (axis: 'x' | 'y' | 'z', label: string, val: string) => (
            <label key={axis} className="axis-field">
              <span className="axis-tag">{label}</span>
              <input
                type="text"
                inputMode="decimal"
                disabled={inactive}
                className={placeholder ? 'is-placeholder' : ''}
                value={val}
                onFocus={() => handleFieldFocus(id)}
                onKeyDown={() => noteKeyin(id)}
                onChange={(e) => updateAxis(id, axis, e.target.value)}
                onBlur={() => {
                  if (d) {
                    tryApplyCoords(id, d)
                    setDraft((prev) => {
                      const next = { ...prev }
                      delete next[id]
                      return next
                    })
                  }
                }}
              />
            </label>
          )

          return (
            <div
              key={id}
              className={`pt-row${inactive ? ' pt-row--inactive' : ''}`}
              data-picking={picking ? 'true' : 'false'}
            >
              <div className="pt-title">{titles[id]}</div>
              <div
                className="pt-fields-wrap"
                onMouseEnter={() => onFieldsMouseEnter(id)}
                onMouseLeave={() => onFieldsMouseLeave(id)}
              >
                <div className="pt-fields">
                  {field('x', 'X', x)}
                  {field('y', 'Y', y)}
                  {field('z', 'Z', z)}
                </div>
                <CanvasPickHint visible={hintRow === id} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
