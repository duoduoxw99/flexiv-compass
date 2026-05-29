/** 普通直圆柱：半径 1、高度 2、轴向 +Y、中心在原点 */
export function ModelBody() {
  return (
    <mesh castShadow receiveShadow>
      <cylinderGeometry args={[1, 1, 2, 48]} />
      <meshStandardMaterial color="#cccccc" roughness={0.82} metalness={0} />
    </mesh>
  )
}
