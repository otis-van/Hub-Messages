import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AppState, BadgeMap, ScreenPickerRequest, ServiceInstance } from '@shared/types'
import Sidebar from './components/Sidebar'
import ServiceView from './components/ServiceView'
import Settings, { type SettingsTab } from './components/Settings'
import ScreenPicker from './components/ScreenPicker'
import { drawOverlayIcon } from './overlayIcon'
import { useTheme } from './useTheme'
import { Win } from './components/ui'
import { accentFor } from './accent'
import { getService } from '@services/index'
import AccountTabs from './components/AccountTabs'
import { accountLabel } from './labels'

/** A service with "Sleep when idle" is unloaded after this long in the background. */
const IDLE_MS = 10 * 60_000

export default function App() {
  const [state, setState] = useState<AppState | null>(null)
  const [badges, setBadges] = useState<BadgeMap>({})
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null)
  const [pickers, setPickers] = useState<ScreenPickerRequest[]>([])
  // Services whose page is unloaded to save memory. Opening one loads it again.
  const [asleep, setAsleep] = useState<ReadonlySet<string>>(new Set())
  const lastSeen = useRef<Record<string, number>>({})
  const activeRef = useRef<string | null>(null)

  useEffect(() => {
    void window.hub.getState().then(setState)
    void window.hub.getBadges().then(setBadges)
    const offs = [
      window.hub.onState(setState),
      window.hub.onBadges(setBadges),
      window.hub.onOpenSettings(() => setSettingsTab((t) => t ?? 'general')),
      window.hub.onScreenPicker((req) => setPickers((p) => [...p, req]))
    ]
    return () => offs.forEach((off) => off())
  }, [])

  useTheme(state?.settings.theme)

  const activate = useCallback((id: string) => {
    setState((s) => {
      const inst = s?.instances.find((i) => i.id === id)
      return s && inst ? { ...s, activeId: id, lastActive: { ...s.lastActive, [inst.serviceId]: id } } : s
    })
    void window.hub.setActive(id)
  }, [])

  // Shortcut / notification click / tray: show that service.
  useEffect(() => window.hub.onActivate(activate), [activate])

  // "Sleep now" from the right-click menu.
  useEffect(
    () =>
      window.hub.onSleep((id) => {
        if (id !== activeRef.current) setAsleep((s) => new Set(s).add(id))
      }),
    []
  )

  const reorder = useCallback((instances: ServiceInstance[]) => {
    setState((s) => (s ? { ...s, instances } : s))
    void window.hub.reorderInstances(instances.map((i) => i.id))
  }, [])

  const onAdded = useCallback(
    (instance: ServiceInstance) => {
      activate(instance.id)
    },
    [activate]
  )

  const enabled = useMemo(() => state?.instances.filter((i) => i.enabled) ?? [], [state])

  // Windows taskbar overlay with the total unread count.
  const total = useMemo(() => {
    let direct = 0
    let indirect = 0
    for (const i of enabled) {
      direct += badges[i.id]?.direct ?? 0
      indirect += badges[i.id]?.indirect ?? 0
    }
    return { direct, indirect }
  }, [badges, enabled])

  useEffect(() => {
    if (window.hub.platform !== 'win32') return
    const description = total.direct ? `${total.direct} unread messages` : total.indirect ? 'New activity' : ''
    window.hub.setOverlayIcon(drawOverlayIcon(total), description)
  }, [total])

  useEffect(() => {
    document.title = total.direct ? `(${total.direct}) Hub` : 'Hub'
  }, [total])

  const activeId = state && enabled.some((i) => i.id === state.activeId) ? state.activeId : (enabled[0]?.id ?? null)
  activeRef.current = activeId

  // At startup, services set to sleep stay unloaded until opened.
  const started = useRef(false)
  useEffect(() => {
    if (!state || started.current) return
    started.current = true
    setAsleep(new Set(enabled.filter((i) => i.sleepWhenIdle && i.id !== activeId).map((i) => i.id)))
  }, [state, enabled, activeId])

  // Opening a service wakes it; leaving one starts its idle clock.
  useEffect(() => {
    if (!activeId) return
    setAsleep((s) => {
      if (!s.has(activeId)) return s
      const next = new Set(s)
      next.delete(activeId)
      return next
    })
    return () => {
      lastSeen.current[activeId] = Date.now()
    }
  }, [activeId])

  // Every half minute, put services that have been in the background too long to sleep.
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now()
      const due = enabled.filter((i) => {
        if (!i.sleepWhenIdle || i.id === activeRef.current) return false
        lastSeen.current[i.id] ??= now
        return now - lastSeen.current[i.id] >= IDLE_MS
      })
      if (due.length) setAsleep((s) => (due.every((i) => s.has(i.id)) ? s : new Set([...s, ...due.map((i) => i.id)])))
    }, 30_000)
    return () => clearInterval(timer)
  }, [enabled])

  if (!state) return null

  const picker = pickers[0]

  const activeInstance = enabled.find((i) => i.id === activeId)
  const activeService = activeInstance ? getService(activeInstance.serviceId) : undefined
  // All enabled accounts of the shown service: one sidebar icon, switched with the tabs in the title bar.
  const accounts = activeInstance ? enabled.filter((i) => i.serviceId === activeInstance.serviceId) : []
  const activeLabel = activeService ? (accounts.length > 1 ? activeService.name : accountLabel(activeInstance!)) : 'hub'
  const activeBadge = accounts.reduce((n, i) => n + (badges[i.id]?.direct ?? 0), 0)

  const addAccount = async (serviceId: string) => {
    const created = await window.hub.addInstance(serviceId)
    if (created) activate(created.id)
  }

  return (
    <div className="app">
      <Sidebar
        instances={state.instances}
        activeId={activeId}
        lastActive={state.lastActive ?? {}}
        badges={badges}
        asleep={asleep}
        onSelect={activate}
        onReorder={reorder}
        onAdd={() => setSettingsTab('services')}
        onOpenSettings={() => setSettingsTab('general')}
      />
      <Win
        className="stage"
        title={activeBadge ? `${activeLabel} — ${activeBadge} unread` : activeLabel}
        color={activeService ? accentFor(activeService.id) : 'var(--yellow)'}
        right={
          activeInstance && (
            <>
            <AccountTabs
              accounts={accounts}
              activeId={activeInstance.id}
              badges={badges}
              asleep={asleep}
              onSelect={activate}
              onAdd={() => void addAccount(activeInstance.serviceId)}
            />
            <button
              type="button"
              className="bar-btn"
              title="Reload"
              aria-label={`Reload ${activeLabel}`}
              onClick={() => void window.hub.reloadInstance(activeInstance.id)}
            >
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M15.5 8A6 6 0 1 0 16 12" />
                <path d="M16 3.5V8h-4.5" />
              </svg>
            </button>
            </>
          )
        }
      >
        {enabled.map((instance) =>
          asleep.has(instance.id) && instance.id !== activeId ? null : (
            <ServiceView key={instance.id} instance={instance} active={instance.id === activeId} />
          )
        )}
        {enabled.length === 0 && (
          <div className="overlay">
            <div className="empty-card boxed">
              <span className="title" style={{ fontSize: 26 }}>Nothing here yet</span>
              <p className="muted" style={{ margin: 0 }}>Add WhatsApp, Telegram, Discord, Instagram or Gmail, or switch one back on.</p>
              <button type="button" className="btn" onClick={() => setSettingsTab('services')}>
                Add or enable a service
              </button>
            </div>
          </div>
        )}
      </Win>

      {settingsTab && (
        <Settings
          key={settingsTab}
          state={state}
          initialTab={settingsTab}
          onClose={() => setSettingsTab(null)}
          onAdded={onAdded}
        />
      )}
      {picker && (
        <ScreenPicker
          key={picker.requestId}
          request={picker}
          onDone={(sourceId) => {
            window.hub.respondScreenPicker(picker.requestId, sourceId)
            setPickers((p) => p.slice(1))
          }}
        />
      )}
    </div>
  )
}
