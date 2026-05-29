import * as THREE from 'three'

const EPS = 1e-6

export type FrameValidity =
  | { ok: true; X: THREE.Vector3; Y: THREE.Vector3; Z: THREE.Vector3 }
  | { ok: false; reason: 'px_coincident' | 'pxy_collinear' }

/** 右手坐标系：X = O→Px 单位向量；Y 在 O-Pxy 平面内与 X 垂直；Z = X×Y */
export function computeFrame(
  O: THREE.Vector3,
  Px: THREE.Vector3,
  Pxy: THREE.Vector3,
): FrameValidity {
  const ox = new THREE.Vector3().subVectors(Px, O)
  if (ox.lengthSq() < EPS * EPS) {
    return { ok: false, reason: 'px_coincident' }
  }
  const X = ox.clone().normalize()

  const op = new THREE.Vector3().subVectors(Pxy, O)
  const proj = X.clone().multiplyScalar(op.dot(X))
  const yDir = new THREE.Vector3().subVectors(op, proj)
  if (yDir.lengthSq() < EPS * EPS) {
    return { ok: false, reason: 'pxy_collinear' }
  }
  const Y = yDir.normalize()
  const Z = new THREE.Vector3().crossVectors(X, Y).normalize()
  return { ok: true, X, Y, Z }
}

export function pointOnAxis(O: THREE.Vector3, direction: THREE.Vector3, P: THREE.Vector3): boolean {
  const d = direction.clone().normalize()
  const op = new THREE.Vector3().subVectors(P, O)
  const cross = new THREE.Vector3().crossVectors(d, op)
  return cross.lengthSq() < EPS * EPS
}
