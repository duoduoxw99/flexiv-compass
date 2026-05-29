type Props = {
  visible: boolean
}

export function CanvasPickHint({ visible }: Props) {
  if (!visible) return null

  return (
    <div className="pt-canvas-tip" role="status" aria-live="polite">
      <div className="pt-canvas-tip-arrow" aria-hidden />
      <div className="pt-canvas-tip-body">
        <p className="pt-canvas-tip-text">
          You can also click the 3D model to place this point — coordinates update
          live as you move the cursor.
        </p>
      </div>
    </div>
  )
}
