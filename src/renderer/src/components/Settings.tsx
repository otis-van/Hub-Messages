import { useState, type CSSProperties, type ReactNode } from 'react'
import { getService, SERVICES } from '@services/index'
import type { AppState, DevicePermission, ServiceInstance, Theme } from '@shared/types'
import { iconUrl } from '../serviceIcons'
import { accentFor } from '../accent'
import { groupByService } from '@shared/groups'
import { Button, Modal, Toggle } from './ui'

export type SettingsTab = 'general' | 'services' | 'shortcuts'

interface Props {
  state: AppState
  initialTab?: SettingsTab
  onClose(): void
  onAdded(instance: ServiceInstance): void
}

const mod = window.hub.platform === 'darwin' ? '⌘' : 'Ctrl'

export default function Settings({ state, initialTab = 'general', onClose, onAdded }: Props) {
  const [tab, setTab] = useState<SettingsTab>(initialTab)
  const tabs: [SettingsTab, string, string][] = [
    ['general', 'General', 'var(--yellow)'],
    ['services', 'Services', 'var(--lime)'],
    ['shortcuts', 'Shortcuts', 'var(--blue)']
  ]

  return (
    <Modal title="settings" onClose={onClose} wide>
      <div className="flex min-h-[440px]">
        <nav
          className="flex w-44 shrink-0 flex-col gap-1.5 p-3"
          style={{ borderRight: 'var(--bw) solid var(--ink)', background: 'var(--surface-alt)' }}
        >
          {tabs.map(([id, label, colour]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={tab === id ? 'page' : undefined}
              className={`nav-item ${tab === id ? 'on' : ''}`}
              style={{ '--c': colour } as CSSProperties}
            >
              <span className="nav-dot" />
              {label}
            </button>
          ))}
        </nav>
        <div className="min-w-0 flex-1 px-6 py-4">
          {tab === 'general' && <General state={state} />}
          {tab === 'services' && <Services state={state} onAdded={onAdded} />}
          {tab === 'shortcuts' && <Shortcuts />}
        </div>
      </div>
    </Modal>
  )
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <h3 className="title mb-3" style={{ fontSize: 20, margin: '4px 0 12px' }}>
      {children}
    </h3>
  )
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="row">
      <div>
        <div className="font-bold">{label}</div>
        {hint && <div className="muted text-xs">{hint}</div>}
      </div>
      {children}
    </div>
  )
}

/** Hardware acceleration as Hub was started with: changing it needs a restart. */
let gpuAtStart: boolean | undefined

function General({ state }: { state: AppState }) {
  const { settings } = state
  gpuAtStart ??= settings.hardwareAcceleration
  const isMac = window.hub.platform === 'darwin'
  return (
    <section>
      <Heading>General</Heading>
      <Row label="Theme" hint="Appearance of Hub's own interface. Space age is Ruota's 1970s mission console.">
        <div className="seg" role="radiogroup" aria-label="Theme">
          {(
            [
              ['system', 'System'],
              ['light', 'Light'],
              ['dark', 'Dark'],
              ['space', 'Space age']
            ] as [Theme, string][]
          ).map(([t, label]) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={settings.theme === t}
              onClick={() => void window.hub.setSettings({ theme: t })}
              className={settings.theme === t ? 'on' : ''}
            >
              {label}
            </button>
          ))}
        </div>
      </Row>
      {!isMac && (
        <Row label="Minimize to tray on close" hint="Closing the window keeps Hub running in the tray.">
          <Toggle
            label="Minimize to tray on close"
            checked={settings.closeToTray}
            onChange={(v) => void window.hub.setSettings({ closeToTray: v })}
          />
        </Row>
      )}
      <Row label="Launch at startup" hint="Start Hub hidden in the tray when you log in (installed app only).">
        <Toggle
          label="Launch at startup"
          checked={settings.launchAtStartup}
          onChange={(v) => void window.hub.setSettings({ launchAtStartup: v })}
        />
      </Row>
      <Row
        label="Hardware acceleration"
        hint="Draw pages with the graphics card. Off uses much less memory (about 60 MB per service); turn it on if video calls stutter."
      >
        <Toggle
          label="Hardware acceleration"
          checked={settings.hardwareAcceleration}
          onChange={(v) => void window.hub.setSettings({ hardwareAcceleration: v })}
        />
      </Row>
      {settings.hardwareAcceleration !== gpuAtStart && (
        <Row label="Restart needed" hint="Hardware acceleration changes after Hub restarts.">
          <Button variant="primary" onClick={() => void window.hub.restart()}>
            Restart Hub
          </Button>
        </Row>
      )}
    </section>
  )
}

const PERM_LABEL: Record<DevicePermission, string> = { camera: 'Camera', microphone: 'Microphone' }

function Services({ state, onAdded }: { state: AppState; onAdded(i: ServiceInstance): void }) {
  const add = async (serviceId: string) => {
    const created = await window.hub.addInstance(serviceId)
    if (created) onAdded(created)
  }
  const groups = groupByService(state.instances)
  /** Swap a service with its neighbour (all its accounts move with it). */
  const move = (idx: number, dir: -1 | 1) => {
    const next = [...groups]
    const [g] = next.splice(idx, 1)
    next.splice(idx + dir, 0, g)
    void window.hub.reorderInstances(next.flatMap((x) => x.instances.map((i) => i.id)))
  }

  return (
    <section className="space-y-7">
      <div>
        <Heading>Your services</Heading>
        {groups.length === 0 && <p className="muted">No services yet. Add one below.</p>}
        <p className="muted mb-4 text-xs">
          Use the arrows (or drag the icons in the sidebar) to change the order. Accounts of the same service share one
          sidebar icon. &ldquo;Sleep when idle&rdquo; unloads an account after 10 minutes in the background to save
          memory; it shows no notifications while asleep and loads again when you open it.
        </p>
        <ol className="space-y-7">
          {groups.map((g, idx) => {
            const service = getService(g.serviceId)
            if (!service) return null
            return (
              <li key={g.serviceId}>
                <div className="svc-head mb-3 flex items-center gap-3">
                  <img src={iconUrl(service.icon)} alt="" className="h-7 w-7" />
                  <span className="title" style={{ fontSize: 17 }}>
                    {service.name}
                  </span>
                  <span className="label">
                    {g.instances.length} {g.instances.length === 1 ? 'account' : 'accounts'}
                  </span>
                  <span className="flex-1" />
                  {service.allowMultiple && (
                    <Button onClick={() => void add(g.serviceId)}>Add account</Button>
                  )}
                  <button
                    type="button"
                    className="bar-btn"
                    title="Move up"
                    aria-label={`Move ${service.name} up`}
                    disabled={idx === 0}
                    onClick={() => move(idx, -1)}
                  >
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M5 12l5-5 5 5" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="bar-btn"
                    title="Move down"
                    aria-label={`Move ${service.name} down`}
                    disabled={idx === groups.length - 1}
                    onClick={() => move(idx, 1)}
                  >
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M5 8l5 5 5-5" />
                    </svg>
                  </button>
                </div>
                <ul className="space-y-3">
                  {g.instances.map((inst) => (
                    <InstanceRow key={inst.id} instance={inst} permissions={state.permissions[inst.id]} />
                  ))}
                </ul>
              </li>
            )
          })}
        </ol>
      </div>

      <div>
        <Heading>Add a service</Heading>
        <div className="grid grid-cols-3 gap-4 sm:grid-cols-5">
          {SERVICES.map((s) => {
            const count = state.instances.filter((i) => i.serviceId === s.id).length
            const blocked = count > 0 && !s.allowMultiple
            return (
              <button
                key={s.id}
                type="button"
                disabled={blocked}
                onClick={() => void add(s.id)}
                className="card"
                style={{ '--c': accentFor(s.id) } as CSSProperties}
              >
                <img src={iconUrl(s.icon)} alt="" className="h-9 w-9" />
                <span className="font-bold">{s.name}</span>
                <span className="label" style={{ color: 'inherit', opacity: 0.7 }}>
                  {count > 0 ? 'Another account' : 'Add'}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function InstanceRow({
  instance,
  permissions
}: {
  instance: ServiceInstance
  permissions: AppState['permissions'][string] | undefined
}) {
  const service = getService(instance.serviceId)
  const [name, setName] = useState(instance.name ?? '')
  if (!service) return null
  const update = (patch: Parameters<typeof window.hub.updateInstance>[1]) =>
    void window.hub.updateInstance(instance.id, patch)
  const commitName = () => {
    if ((instance.name ?? '') !== name.trim()) update({ name: name.trim() })
  }
  const perms = Object.entries(permissions ?? {}) as [DevicePermission, string][]
  const accent = accentFor(service.id)

  return (
    <li className="boxed overflow-hidden" style={{ boxShadow: 'var(--drop-sm)' }}>
      <div
        className={`inst-head flex items-center gap-3 px-3 py-2 ${instance.enabled ? '' : 'off'}`}
        style={{
          background: instance.enabled ? accent : 'var(--surface-alt)',
          borderBottom: 'var(--bw) solid var(--ink)'
        }}
      >
        <img src={iconUrl(service.icon)} alt="" className={`h-8 w-8 ${instance.enabled ? '' : 'grayscale'}`} />
        <input
          value={name}
          placeholder={instance.autoName ?? service.name}
          aria-label={`Name for ${instance.name ?? service.name}`}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          maxLength={64}
          className="field flex-1"
        />
        <label className="inst-state pixel flex items-center gap-2 text-[11px]">
          {instance.enabled ? 'On' : 'Off'}
          <Toggle label="Enabled" checked={instance.enabled} onChange={(v) => update({ enabled: v })} />
        </label>
      </div>

      <div className="space-y-3 p-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-bold">
          <label className="flex items-center gap-2">
            <Toggle
              label="Mute notifications"
              checked={instance.muteNotifications === true}
              onChange={(v) => update({ muteNotifications: v })}
            />
            Mute notifications
          </label>
          <label className="flex items-center gap-2">
            <Toggle
              label="Mute audio"
              checked={instance.muteAudio === true}
              onChange={(v) => update({ muteAudio: v })}
            />
            Mute audio
          </label>
          <label
            className="flex items-center gap-2"
            title="Unloads the page after 10 minutes in the background to save memory. No notifications while asleep; opening it loads it again."
          >
            <Toggle
              label="Sleep when idle"
              checked={instance.sleepWhenIdle === true}
              onChange={(v) => update({ sleepWhenIdle: v })}
            />
            Sleep when idle
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {perms.length === 0 ? (
              <span className="muted">Camera &amp; microphone: ask when needed</span>
            ) : (
              <>
                {perms.map(([p, d]) => (
                  <span
                    key={p}
                    className="chip"
                    style={{ background: d === 'granted' ? 'var(--lime)' : 'var(--red)' }}
                  >
                    {PERM_LABEL[p]}: {d === 'granted' ? 'allowed' : 'blocked'}
                  </span>
                ))}
                <Button onClick={() => void window.hub.resetPermissions(instance.id)} title="Ask again next time">
                  Reset
                </Button>
              </>
            )}
          </div>
          <div className="flex gap-2">
            <Button onClick={() => void window.hub.reloadInstance(instance.id)} disabled={!instance.enabled}>
              Reload
            </Button>
            <Button onClick={() => void window.hub.clearInstanceData(instance.id)}>Clear cache &amp; log out</Button>
            <Button variant="danger" onClick={() => void window.hub.removeInstance(instance.id)}>
              Remove
            </Button>
          </div>
        </div>
      </div>
    </li>
  )
}

function Shortcuts() {
  const rows: [string, string][] = [
    [`${mod} + 1 … 9`, 'Switch to service 1–9'],
    ['Ctrl + Tab / Ctrl + Shift + Tab', 'Next / previous account (all services)'],
    [`${mod} + R`, 'Reload current service'],
    [`${mod} + Shift + R`, 'Reload current service, ignoring cache'],
    [`${mod} + ,`, 'Open settings'],
    ...(window.hub.platform === 'darwin' ? [] : ([['Ctrl + Q', 'Quit Hub']] as [string, string][]))
  ]
  return (
    <section>
      <Heading>Shortcuts</Heading>
      <table className="w-full text-sm">
        <tbody>
          {rows.map(([keys, action]) => (
            <tr key={keys} style={{ borderBottom: '2px dashed var(--surface-alt)' }}>
              <td className="py-2.5 pr-4">
                <kbd className="key">{keys}</kbd>
              </td>
              <td className="py-2.5 font-bold">{action}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
