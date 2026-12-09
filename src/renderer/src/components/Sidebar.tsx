import { useState, type CSSProperties, type ReactNode } from 'react'
import { getService } from '@services/index'
import type { BadgeCount, BadgeMap, ServiceInstance } from '@shared/types'
import { groupByService, groupTarget } from '@shared/groups'
import { iconUrl } from '../serviceIcons'
import { accentFor } from '../accent'
import { accountLabel } from '../labels'

interface Props {
  instances: ServiceInstance[]
  activeId: string | null
  lastActive: Record<string, string>
  badges: BadgeMap
  /** Accounts whose page is unloaded to save memory. */
  asleep: ReadonlySet<string>
  onSelect(id: string): void
  onReorder(instances: ServiceInstance[]): void
  onAdd(): void
  onOpenSettings(): void
}

function Badge({ badge }: { badge: BadgeCount }) {
  if (badge.direct > 0) return <span className="badge">{badge.direct > 99 ? '99+' : badge.direct}</span>
  if (badge.indirect > 0) return <span className="dot" />
  return null
}

/** One icon per service; a service with several accounts shows their total unread count. */
export default function Sidebar({
  instances,
  activeId,
  lastActive,
  badges,
  asleep,
  onSelect,
  onReorder,
  onAdd,
  onOpenSettings
}: Props) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)
  const groups = groupByService(instances)

  /** Move a whole service (all its accounts) to where another service is. */
  const drop = (targetServiceId: string) => {
    if (!dragId || dragId === targetServiceId) return
    const order = groups.map((g) => g.serviceId)
    const from = order.indexOf(dragId)
    const to = order.indexOf(targetServiceId)
    if (from < 0 || to < 0) return
    const next = [...groups]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    onReorder(next.flatMap((g) => g.instances))
  }

  const activeService = instances.find((i) => i.id === activeId)?.serviceId

  return (
    <nav className="rail boxed" aria-label="Services">
      <div className="logo" aria-hidden>
        <b>hub</b>
      </div>
      <div className="rail-list">
        {groups.map((group) => {
          const service = getService(group.serviceId)
          const target = groupTarget(group, lastActive)
          if (!service || !target) return null
          const enabled = group.instances.filter((i) => i.enabled)
          const total: BadgeCount = { direct: 0, indirect: 0 }
          for (const i of enabled) {
            total.direct += badges[i.id]?.direct ?? 0
            total.indirect += badges[i.id]?.indirect ?? 0
          }
          const name = enabled.length > 1 ? `${service.name} (${enabled.length} accounts)` : accountLabel(target)
          const sleeping = enabled.length > 0 && enabled.every((i) => asleep.has(i.id))
          const label = sleeping ? `${name}, asleep` : name
          const active = group.serviceId === activeService
          const src = iconUrl(service.icon)
          const accent = accentFor(service.id)
          const muted = enabled.every((i) => i.muteNotifications || i.muteAudio)
          return (
            <button
              key={group.serviceId}
              type="button"
              title={label}
              aria-label={total.direct ? `${label}, ${total.direct} unread` : label}
              aria-current={active ? 'page' : undefined}
              draggable
              onClick={() => onSelect(target.id)}
              onContextMenu={(e) => {
                e.preventDefault()
                // The menu acts on the account currently shown for this service.
                window.hub.showServiceMenu(active && activeId ? activeId : target.id)
              }}
              onDragStart={(e) => {
                setDragId(group.serviceId)
                e.dataTransfer.effectAllowed = 'move'
              }}
              onDragOver={(e) => {
                e.preventDefault()
                setOverId(group.serviceId)
              }}
              onDragLeave={() => setOverId((o) => (o === group.serviceId ? null : o))}
              onDrop={(e) => {
                e.preventDefault()
                drop(group.serviceId)
                setOverId(null)
              }}
              onDragEnd={() => {
                setDragId(null)
                setOverId(null)
              }}
              style={{ '--c': accent } as CSSProperties}
              className={[
                'tile',
                active ? 'on' : '',
                sleeping ? 'asleep' : '',
                dragId === group.serviceId ? 'dragging' : '',
                overId === group.serviceId && dragId !== group.serviceId ? 'drop-target' : ''
              ].join(' ')}
            >
              {src ? (
                <img src={src} alt="" draggable={false} />
              ) : (
                <span className="letter" style={{ background: accent }}>
                  {service.name.slice(0, 1)}
                </span>
              )}
              {enabled.length > 1 && (
                <span className="acct-pips" aria-hidden>
                  {enabled.length}
                </span>
              )}
              <Badge badge={total} />
              {muted && <MutedMark />}
              {sleeping && (
                <span className="sleep-mark" aria-hidden>
                  z
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div className="rail-foot">
        <ToolButton label="Add a service" onClick={onAdd}>
          <path d="M12 5v14M5 12h14" />
        </ToolButton>
        <ToolButton label="Settings" onClick={onOpenSettings}>
          {/* Gear (Feather "settings" icon, MIT). */}
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </ToolButton>
      </div>
    </nav>
  )
}

function ToolButton({ label, onClick, children }: { label: string; onClick(): void; children: ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} className="tile tool">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinejoin="round"
        strokeLinecap="round"
        aria-hidden="true"
      >
        {children}
      </svg>
    </button>
  )
}

/** Small speaker-off mark shown when notifications or audio are muted. */
function MutedMark() {
  return (
    <span className="muted-mark" title="Muted">
      <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path d="M9 3.5 5 7H2v6h3l4 3.5zM12.3 7.3l1.7 1.7 1.7-1.7 1.3 1.3-1.7 1.7 1.7 1.7-1.3 1.3-1.7-1.7-1.7 1.7-1.3-1.3 1.7-1.7-1.7-1.7z" />
      </svg>
    </span>
  )
}
