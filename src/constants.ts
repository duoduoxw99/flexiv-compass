/** 坐标轴显示长度（约为初版的 1/4） */
export const AXIS_LEN = 1.35 / 4

export const ORIGIN_DOT_R = 2
export const CAP_DOT_R = 1.25
/** 选点中 hover（12×12：r=5 白心 + #50F9FF 描边 2） */
export const PICK_HOVER_FILL = '#ffffff'
export const PICK_HOVER_STROKE = '#50F9FF'
export const PICK_HOVER_R = 5
export const PICK_HOVER_STROKE_W = 2
/** snap 到特殊点（16×16：r=4 白心 + r=6 外环描边 4、40%） */
export const PICK_SNAP_INNER_R = 4
export const PICK_SNAP_RING_R = 6
export const PICK_SNAP_RING_STROKE = '#50F9FF'
export const PICK_SNAP_RING_STROKE_W = 4
export const PICK_SNAP_RING_STROKE_OPACITY = 0.4

export const STROKE_AXIS = 1.75
export const STROKE_AXIS_MAIN = 2
export const STROKE_PREVIEW = 1.25

/** 已定点标记（8×8 icon：白心 r=3 + #2C3A57 50% 描边 r=3.5） */
export const COMMITTED_FILL = '#ffffff'
export const COMMITTED_STROKE = '#2C3A57'
export const COMMITTED_STROKE_OPACITY = 0.5
/** 2D 叠加：填色圆半径；描边外缘约为 r + strokeWidth/2 ≈ 3.5 */
export const COMMITTED_DOT_R = 3
export const COMMITTED_DOT_R_ORIGIN = 3.45
export const COMMITTED_DOT_STROKE_W = 1
export const COMMITTED_DOT_STROKE_W_ORIGIN = 1.1
