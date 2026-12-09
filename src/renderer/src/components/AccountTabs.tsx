import type { BadgeMap, ServiceInstance } from '@shared/types'
import { accountLabel } from '../labels'

interface Props {
  accounts: ServiceInstance[]
  activeId: string
  badges: BadgeMap
  asleep: ReadonlySet<string>
  onSelect(id: string): void
  onAdd(): void
}

/**
 * Account switcher in the service window's title bar. With one account it is
 * just the "add account" button; with several, one tab per account.
 */
export default function AccountTabs({ accounts, activeId, badges, asleep, onSelect, onAdd }: Props) {
  return (
    <div className="acct-tabs" role="tablist" aria-label="Accounts">
      {accounts.length > 1 &&
        accounts.map((a) => {
          const label = accountLabel(a)
          const unread = badges[a.id]?.direct ?? 0
          const on = a.id === activeId
          return (
            <button
              key={a.id}
              type="button"
              role="tab"
              aria-selected={on}
              title={asleep.has(a.id) ? `${label} (asleep)` : label}
              className={`acct ${on ? 'on' : ''} ${asleep.has(a.id) ? 'asleep' : ''}`}
              onClick={() => onSelect(a.id)}
              onContextMenu={(e) => {
                e.preventDefault()
                window.hub.showServiceMenu(a.id)
              }}
            >
              <span className="acct-name">{label}</span>
              {unread > 0 ? (
                <span className="acct-count">{unread > 99 ? '99+' : unread}</span>
              ) : (badges[a.id]?.indirect ?? 0) > 0 ? (
                <span className="acct-dot" />
              ) : null}
            </button>
          )
        })}
      <button type="button" className="bar-btn" title="Add another account" aria-label="Add another account" onClick={onAdd}>
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" aria-hidden>
          <path d="M10 4.5v11M4.5 10h11" />
        </svg>
      </button>
    </div>
  )
}
