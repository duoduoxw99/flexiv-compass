import { useEffect, useRef, useState } from 'react'

type Props = {
  onCreateFrame: () => void
}

export function AppMenu({ onCreateFrame }: Props) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const handleCreateFrame = () => {
    setOpen(false)
    onCreateFrame()
  }

  return (
    <div className="app-menu-anchor" ref={rootRef}>
      <button
        type="button"
        className="app-menu-btn"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        Menu
      </button>
      {open && (
        <div className="app-menu-dropdown" role="menu">
          <button
            type="button"
            className="app-menu-dropdown-item"
            role="menuitem"
            onClick={handleCreateFrame}
          >
            <span className="app-menu-dropdown-title">Create Frame</span>
            <span className="app-menu-dropdown-desc">Three-point XOY frame</span>
          </button>
        </div>
      )}
    </div>
  )
}
