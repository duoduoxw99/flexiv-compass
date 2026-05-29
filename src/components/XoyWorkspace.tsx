import { useReducer, useEffect, useRef, useLayoutEffect, useState, useMemo } from 'react'
import type { Camera } from 'three'
import { CanvasView } from '../CanvasView'
import { ControlPanel } from '../ControlPanel'
import { AppMenu } from './AppMenu'
import { Frame2DOverlayDom } from './Frame2DOverlayDom'
import { canConfirmFrame, evaluateGeometry } from '../frameStatus'
import { createSnapHoverRef } from '../snapHoverRef'
import { initialXoyState, xoyReducer } from '../xoyState'

export function XoyWorkspace() {
  const [xoyOpen, setXoyOpen] = useState(false)
  const [xoy, dispatch] = useReducer(xoyReducer, undefined, initialXoyState)
  const snapHoverRef = createSnapHoverRef()
  const viewSyncRef = useRef({
    camera: null as Camera | null,
    width: 0,
    height: 0,
  })
  const canvasHostRef = useRef<HTMLDivElement>(null)
  const [overlaySize, setOverlaySize] = useState({ w: 1, h: 1 })

  const geom = useMemo(
    () => evaluateGeometry(xoy.points, xoy.buildMode, xoy.freeCalcActive),
    [xoy.points, xoy.buildMode, xoy.freeCalcActive],
  )

  useLayoutEffect(() => {
    const el = canvasHostRef.current
    if (!el) return
    const apply = () => {
      const r = el.getBoundingClientRect()
      setOverlaySize({
        w: Math.max(1, Math.floor(r.width)),
        h: Math.max(1, Math.floor(r.height)),
      })
    }
    apply()
    const ro = new ResizeObserver(() => apply())
    ro.observe(el)
    return () => ro.disconnect()
  }, [xoyOpen])

  useEffect(() => {
    if (!xoyOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dispatch({ type: 'CANCEL_PICK' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [xoyOpen])

  const openCreateFrame = () => {
    dispatch({ type: 'RESET' })
    setXoyOpen(true)
  }

  return (
    <div className="app-root">
      <AppMenu onCreateFrame={openCreateFrame} />
      <div className={`shell${xoyOpen ? '' : ' shell--viewport-only'}`}>
        {xoyOpen && <ControlPanel xoy={xoy} dispatch={dispatch} />}
        <div className="viewport">
          <div ref={canvasHostRef} className="canvas-host">
            <CanvasView
              xoy={xoy}
              dispatch={dispatch}
              viewSyncRef={viewSyncRef}
              snapHoverRef={snapHoverRef}
            />
            {xoyOpen && (
              <Frame2DOverlayDom
                xoy={xoy}
                snapHoverRef={snapHoverRef}
                viewSyncRef={viewSyncRef}
                width={overlaySize.w}
                height={overlaySize.h}
              />
            )}
          </div>
          {xoyOpen && (
            <div className="hud">
              <div className="actions">
                <button
                  type="button"
                  className="btn primary"
                  disabled={
                    !canConfirmFrame(xoy.points, xoy.buildMode, xoy.freeCalcActive) ||
                    xoy.confirmed
                  }
                  onClick={() => dispatch({ type: 'CONFIRM' })}
                >
                  Confirm · Create frame
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => dispatch({ type: 'RESET' })}
                >
                  Reset
                </button>
              </div>
              {xoy.confirmed && geom.kind === 'valid' && (
                <div className="done-banner">
                  Frame confirmed.
                  <div className="done-grid">
                    <span>X axis</span>
                    <code>
                      ({geom.frame.X.x.toFixed(2)}, {geom.frame.X.y.toFixed(2)},{' '}
                      {geom.frame.X.z.toFixed(2)})
                    </code>
                    <span>Y axis</span>
                    <code>
                      ({geom.frame.Y.x.toFixed(2)}, {geom.frame.Y.y.toFixed(2)},{' '}
                      {geom.frame.Y.z.toFixed(2)})
                    </code>
                    <span>Z axis</span>
                    <code>
                      ({geom.frame.Z.x.toFixed(2)}, {geom.frame.Z.y.toFixed(2)},{' '}
                      {geom.frame.Z.z.toFixed(2)})
                    </code>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
