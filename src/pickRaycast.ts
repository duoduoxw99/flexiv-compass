import * as THREE from 'three'

const CYL_R = 1
const CYL_HALF_H = 1

const _v2 = new THREE.Vector2()
const _plane = new THREE.Plane()
const _hit = new THREE.Vector3()

/** 射线与有限圆柱（轴向 Y、中心原点）求交，取离相机最近的前向交点 */
export function raycastCylinder(
  ray: THREE.Ray,
  radius = CYL_R,
  halfHeight = CYL_HALF_H,
): THREE.Vector3 | null {
  const ox = ray.origin.x
  const oy = ray.origin.y
  const oz = ray.origin.z
  const dx = ray.direction.x
  const dy = ray.direction.y
  const dz = ray.direction.z

  const a = dx * dx + dz * dz
  const b = 2 * (ox * dx + oz * dz)
  const c = ox * ox + oz * oz - radius * radius

  let bestT = Infinity
  let found = false

  const tryT = (t: number) => {
    if (t <= 1e-5) return
    const y = oy + t * dy
    if (y < -halfHeight || y > halfHeight) return
    if (t < bestT) {
      bestT = t
      found = true
    }
  }

  if (a > 1e-10) {
    const disc = b * b - 4 * a * c
    if (disc >= 0) {
      const s = Math.sqrt(disc)
      tryT((-b - s) / (2 * a))
      tryT((-b + s) / (2 * a))
    }
  }

  const capY = (yCap: number) => {
    if (Math.abs(dy) < 1e-10) return
    const t = (yCap - oy) / dy
    const x = ox + t * dx
    const z = oz + t * dz
    if (x * x + z * z <= radius * radius + 1e-6) tryT(t)
  }
  capY(halfHeight)
  capY(-halfHeight)

  if (!found) return null
  return ray.origin.clone().addScaledVector(ray.direction, bestT)
}

/** 射线未击中圆柱时，与过原点、朝向相机的平面求交，保证视口内始终有预览点 */
export function raycastCameraFacingPlane(
  ray: THREE.Ray,
  camera: THREE.Camera,
): THREE.Vector3 | null {
  const normal = new THREE.Vector3()
  camera.getWorldDirection(normal)
  _plane.setFromNormalAndCoplanarPoint(normal, new THREE.Vector3(0, 0, 0))
  const p = ray.intersectPlane(_plane, _hit)
  return p ? p.clone() : null
}

export function clientToNdc(
  clientX: number,
  clientY: number,
  rect: DOMRect,
): THREE.Vector2 {
  _v2.set(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  )
  return _v2
}

export function raycastPickPoint(
  raycaster: THREE.Raycaster,
  camera: THREE.Camera,
  ndc: THREE.Vector2,
  _mesh: THREE.Object3D | null,
): THREE.Vector3 | null {
  raycaster.setFromCamera(ndc, camera)

  // 解析圆柱求交，避免 mesh 三角面导致 hover 抖动
  const onCyl = raycastCylinder(raycaster.ray)
  if (onCyl) return onCyl

  return raycastCameraFacingPlane(raycaster.ray, camera)
}
