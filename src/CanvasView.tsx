import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { buildCylinderSnapPoints, EMPTY_SNAP_HOVER, resolveCylinderSnap } from './snap'
import type { SnapHoverRef } from './snapHoverRef'
import { clientToNdc, raycastPickPoint } from './pickRaycast'
import type { XoyAction, XoyState } from './xoyState'
import { ModelBody } from './components/ModelBody'
import type { R3fViewSync } from './components/Frame2DOverlayDom'

/** 平行投影初始缩放（与原先透视视角接近的构图） */
const ORTHO_ZOOM = 58

function ViewSync({ syncRef }: { syncRef: R3fViewSync }) {
  const { camera, size } = useThree()
  useFrame(() => {
    syncRef.current = { camera, width: size.width, height: size.height }
  })
  return null
}

type CanvasViewProps = {
  xoy: XoyState
  dispatch: React.Dispatch<XoyAction>
  viewSyncRef: R3fViewSync
  snapHoverRef: SnapHoverRef
}

type SceneProps = CanvasViewProps

function PickPointerTracker({
  xoy,
  dispatch,
  snapHoverRef,
}: {
  xoy: XoyState
  dispatch: React.Dispatch<XoyAction>
  snapHoverRef: SnapHoverRef
}) {
  const { camera, gl, raycaster } = useThree()
  const pickMeshRef = useRef<THREE.Mesh>(null)
  const snapCandidates = useMemo(() => buildCylinderSnapPoints(), [])
  const picking = xoy.picking
  const lastClient = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const el = gl.domElement
    const onMove = (e: PointerEvent) => {
      lastClient.current = { x: e.clientX, y: e.clientY }
    }
    el.addEventListener('pointermove', onMove, { passive: true })
    return () => el.removeEventListener('pointermove', onMove)
  }, [gl])

  const resolveAt = (clientX: number, clientY: number) => {
    const el = gl.domElement
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    const ndc = clientToNdc(clientX, clientY, rect)
    raycaster.setFromCamera(ndc, camera)
    const raw = raycastPickPoint(raycaster, camera, ndc, pickMeshRef.current)
    if (!raw) return null
    return resolveCylinderSnap(
      raycaster.ray,
      raw,
      snapCandidates,
      camera,
      { clientX, clientY, rect },
      snapHoverRef.current,
    )
  }

  const lastHoverDispatch = useRef<THREE.Vector3 | null>(null)

  const applyHover = (clientX: number, clientY: number) => {
    const res = resolveAt(clientX, clientY)
    if (!res) return
    snapHoverRef.current = res

    const prev = lastHoverDispatch.current
    if (prev && prev.distanceTo(res.point) < 0.002) {
      return
    }
    const next = res.point.clone()
    lastHoverDispatch.current = next
    dispatch({ type: 'SET_HOVER', v: next })
  }

  useEffect(() => {
    if (!picking) {
      lastHoverDispatch.current = null
      snapHoverRef.current = {
        ...EMPTY_SNAP_HOVER,
        point: EMPTY_SNAP_HOVER.point.clone(),
      }
      return
    }

    const el = gl.domElement

    const onMove = (e: PointerEvent) => {
      lastClient.current = { x: e.clientX, y: e.clientY }
      applyHover(e.clientX, e.clientY)
    }

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      e.preventDefault()
      const res = resolveAt(e.clientX, e.clientY)
      if (res) {
        snapHoverRef.current = res
        dispatch({ type: 'COMMIT_PICK', v: res.point })
      }
    }

    el.addEventListener('pointermove', onMove, { passive: true })
    el.addEventListener('pointerdown', onDown)

    const seed = lastClient.current
    if (seed) applyHover(seed.x, seed.y)
    else {
      const rect = el.getBoundingClientRect()
      applyHover(rect.left + rect.width / 2, rect.top + rect.height / 2)
    }

    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerdown', onDown)
    }
  }, [picking, camera, gl, raycaster, snapCandidates, dispatch, snapHoverRef])

  return (
    <mesh ref={pickMeshRef} visible={false}>
      <cylinderGeometry args={[1, 1, 2, 48]} />
      <meshBasicMaterial />
    </mesh>
  )
}

function Scene({ xoy, dispatch, snapHoverRef, viewSyncRef }: SceneProps) {
  return (
    <>
      <ViewSync syncRef={viewSyncRef} />
      <color attach="background" args={['#e1ecf7']} />
      <ambientLight intensity={0.72} />
      <directionalLight
        position={[5, 8, 6]}
        intensity={0.95}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
      />
      <directionalLight position={[-4, 3, -3]} intensity={0.38} />

      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.25, 0]}>
        <planeGeometry args={[30, 30]} />
        <meshStandardMaterial color="#d2e4f5" roughness={1} metalness={0} />
      </mesh>

      <ModelBody />
      <PickPointerTracker xoy={xoy} dispatch={dispatch} snapHoverRef={snapHoverRef} />

      <OrbitControls
        makeDefault
        enabled={!xoy.picking}
        enablePan={!xoy.picking}
        minZoom={36}
        maxZoom={110}
        target={[0, 0, 0]}
      />
    </>
  )
}

export function CanvasView(props: CanvasViewProps) {
  return (
    <Canvas
      orthographic
      shadows
      camera={{
        position: [4.2, 2.6, 4.2],
        zoom: ORTHO_ZOOM,
        near: -100,
        far: 200,
      }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.setClearColor(new THREE.Color('#e1ecf7'), 1)
      }}
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        cursor: props.xoy.picking ? 'crosshair' : 'default',
      }}
    >
      <Scene {...props} />
    </Canvas>
  )
}
