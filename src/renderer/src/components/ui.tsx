import { useEffect, type CSSProperties, type ReactNode } from 'react'

export function Toggle({
  checked,
  onChange,
  label,
  disabled
}: {
  checked: boolean
  onChange(value: boolean): void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`switch ${checked ? 'on' : ''}`}
    >
      <i />
    </button>
  )
}

export function Button({
  children,
  onClick,
  variant = 'default',
  disabled,
  title,
  big
}: {
  children: ReactNode
  onClick(): void
  variant?: 'default' | 'primary' | 'danger'
  disabled?: boolean
  title?: string
  big?: boolean
}) {
  const colour = { default: 'surface', primary: '', danger: 'red' }[variant]
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`btn ${big ? '' : 'small'} ${colour}`}
    >
      {children}
    </button>
  )
}

export function CloseIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden>
      <path d="M5 5l10 10M15 5L5 15" />
    </svg>
  )
}

/** Card in the style of an old operating system window, like Ruota's. */
export function Win({
  title,
  color,
  right,
  className,
  style,
  children
}: {
  title: string
  color?: string
  right?: ReactNode
  className?: string
  style?: CSSProperties
  children?: ReactNode
}) {
  return (
    <section className={`win ${className ?? ''}`} style={style}>
      <header className="win-bar" style={color ? { background: color } : undefined}>
        <span className="win-title">{title}</span>
        {right}
      </header>
      <div className="win-body">{children}</div>
    </section>
  )
}

/** Centered modal window; closes on Escape or backdrop click. */
export function Modal({
  title,
  onClose,
  children,
  wide,
  color
}: {
  title: string
  onClose(): void
  children: ReactNode
  wide?: boolean
  color?: string
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="contents">
        <Win
          title={title}
          color={color}
          className={wide ? 'wide' : undefined}
          right={
            <button type="button" className="bar-btn" onClick={onClose} aria-label="Close" title="Close">
              <CloseIcon />
            </button>
          }
        >
          {children}
        </Win>
      </div>
    </div>
  )
}
