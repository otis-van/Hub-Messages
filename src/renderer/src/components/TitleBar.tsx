/**
 * Replaces the Windows/Linux title bar, in Ruota's style: drag it to move the
 * window, double-click to maximize, and round buttons on the right minimize,
 * maximize and close it. macOS keeps its native title bar, so nothing is drawn there.
 */
export default function TitleBar() {
  if (window.hub?.platform === 'darwin') return null
  const control = (action: 'close' | 'minimize' | 'maximize') => void window.hub?.windowControl(action)
  return (
    <header className="titlebar" onDoubleClick={() => control('maximize')}>
      <span className="titlebar-name">hub.exe</span>
      <span className="titlebar-btns" onDoubleClick={(e) => e.stopPropagation()}>
        <button type="button" className="min" title="Minimize" aria-label="Minimize" onClick={() => control('minimize')}>
          <svg viewBox="0 0 16 16" aria-hidden>
            <path d="M3.5 8h9" />
          </svg>
        </button>
        <button type="button" className="max" title="Maximize" aria-label="Maximize" onClick={() => control('maximize')}>
          <svg viewBox="0 0 16 16" aria-hidden>
            <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" />
          </svg>
        </button>
        <button type="button" className="close" title="Close" aria-label="Close" onClick={() => control('close')}>
          <svg viewBox="0 0 16 16" aria-hidden>
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </span>
    </header>
  )
}
