import { EventEmitter } from 'node:events'
import Store from 'electron-store'
import { getService, SERVICES } from '@services/index'
import type {
  AppState,
  DevicePermission,
  InstancePatch,
  PermissionDecision,
  PermissionMap,
  ServiceInstance,
  Theme
} from '@shared/types'
import { keepServicesTogether } from '@shared/groups'

interface Schema {
  instances: ServiceInstance[]
  activeId: string | null
  /** Last account shown per service id. */
  lastActive: Record<string, string>
  windowBounds: { x?: number; y?: number; width: number; height: number; maximized?: boolean }
  /** Windows/Linux: closing the window hides it to the tray instead of quitting. */
  closeToTray: boolean
  theme: Theme
  permissions: PermissionMap
  /** Draw with the GPU. Off by default: it costs about 60 MB per service. */
  hardwareAcceleration: boolean
}

const defaultInstances: ServiceInstance[] = SERVICES.map((s) => ({
  id: `${s.id}-1`,
  serviceId: s.id,
  enabled: true
}))

export const store = new Store<Schema>({
  name: 'hub-settings',
  defaults: {
    instances: defaultInstances,
    activeId: defaultInstances[0]?.id ?? null,
    lastActive: {},
    windowBounds: { width: 1280, height: 820 },
    closeToTray: true,
    theme: 'system',
    permissions: {},
    hardwareAcceleration: false
  }
})

/** Emits 'change' whenever something in AppState changes. */
export const stateEvents = new EventEmitter()
const changed = (): void => {
  stateEvents.emit('change')
}

export function instances(): ServiceInstance[] {
  return keepServicesTogether(store.get('instances'))
}

export function instanceById(id: string): ServiceInstance | undefined {
  return instances().find((i) => i.id === id)
}

export function instanceLabel(instance: ServiceInstance): string {
  return instance.name ?? instance.autoName ?? getService(instance.serviceId)?.name ?? instance.serviceId
}

/** Reorder instances. `ids` must be a permutation of the current ids. */
export function reorderInstances(ids: unknown): void {
  const list = instances()
  if (!Array.isArray(ids) || ids.length !== list.length) return
  const byId = new Map(list.map((i) => [i.id, i]))
  const next: ServiceInstance[] = []
  for (const id of ids) {
    const inst = typeof id === 'string' ? byId.get(id) : undefined
    if (!inst) return
    byId.delete(id as string)
    next.push(inst)
  }
  // Accounts of one service move together (the sidebar shows one icon per service).
  store.set('instances', keepServicesTogether(next))
  changed()
}

/** Create a new account of a service with the lowest free `<service>-<n>` id. */
export function addInstance(serviceId: unknown): ServiceInstance | null {
  if (typeof serviceId !== 'string') return null
  const service = getService(serviceId)
  if (!service) return null
  const list = instances()
  const existing = list.filter((i) => i.serviceId === serviceId)
  if (existing.length > 0 && !service.allowMultiple) return null
  let n = 1
  while (list.some((i) => i.id === `${serviceId}-${n}`)) n++
  const instance: ServiceInstance = {
    id: `${serviceId}-${n}`,
    serviceId,
    enabled: true,
    // Extra accounts are called e.g. "WhatsApp 2". Services that name accounts from the page (Gmail)
    // keep that as a placeholder, replaced by the email address once signed in.
    ...(existing.length > 0
      ? { [service.accountFromTitle ? 'autoName' : 'name']: `${service.name} ${existing.length + 1}` }
      : {})
  }
  // New accounts go right after the service's other accounts.
  const at = existing.length ? list.indexOf(existing[existing.length - 1]) + 1 : list.length
  store.set('instances', [...list.slice(0, at), instance, ...list.slice(at)])
  changed()
  return instance
}

/** Apply a validated patch from the renderer. */
export function updateInstance(id: unknown, patch: unknown): ServiceInstance | null {
  if (typeof id !== 'string' || !patch || typeof patch !== 'object') return null
  const p = patch as Record<string, unknown>
  const list = instances()
  const idx = list.findIndex((i) => i.id === id)
  if (idx < 0) return null
  const next: ServiceInstance = { ...list[idx] }
  const clean: InstancePatch = {}
  if ('name' in p) {
    const name = typeof p.name === 'string' ? p.name.trim().slice(0, 64) : ''
    if (name) next.name = clean.name = name
    else delete next.name
  }
  for (const key of ['enabled', 'muteNotifications', 'muteAudio', 'sleepWhenIdle'] as const) {
    if (typeof p[key] === 'boolean') next[key] = clean[key] = p[key] as boolean
  }
  list[idx] = next
  store.set('instances', list)
  if (next.enabled === false && store.get('activeId') === id) {
    store.set('activeId', list.find((i) => i.enabled)?.id ?? null)
  }
  changed()
  return next
}

export function removeInstanceFromStore(id: string): void {
  store.set(
    'instances',
    instances().filter((i) => i.id !== id)
  )
  const perms = { ...store.get('permissions') }
  delete perms[id]
  store.set('permissions', perms)
  if (store.get('activeId') === id) store.set('activeId', instances().find((i) => i.enabled)?.id ?? null)
  changed()
}

export function setActiveId(id: unknown): void {
  const inst = typeof id === 'string' ? instanceById(id) : undefined
  if (!inst) return
  store.set('activeId', inst.id)
  store.set('lastActive', { ...store.get('lastActive'), [inst.serviceId]: inst.id })
}

/** Remember the account name a page shows (e.g. the Gmail address). Returns true if it changed. */
export function setAutoName(id: string, autoName: string): boolean {
  const list = store.get('instances')
  const idx = list.findIndex((i) => i.id === id)
  const name = autoName.trim().slice(0, 64)
  if (idx < 0 || !name || list[idx].autoName === name) return false
  list[idx] = { ...list[idx], autoName: name }
  store.set('instances', list)
  changed()
  return true
}

export function getPermission(instanceId: string, perm: DevicePermission): PermissionDecision | undefined {
  return store.get('permissions')[instanceId]?.[perm]
}

export function setPermission(instanceId: string, perm: DevicePermission, decision: PermissionDecision): void {
  const perms = store.get('permissions')
  store.set('permissions', { ...perms, [instanceId]: { ...perms[instanceId], [perm]: decision } })
  changed()
}

export function resetPermissions(instanceId: string): void {
  const perms = { ...store.get('permissions') }
  delete perms[instanceId]
  store.set('permissions', perms)
  changed()
}

export function setTheme(theme: unknown): void {
  if (theme === 'system' || theme === 'light' || theme === 'dark' || theme === 'space') {
    store.set('theme', theme)
    changed()
  }
}

export function setCloseToTray(value: unknown): void {
  if (typeof value === 'boolean') {
    store.set('closeToTray', value)
    changed()
  }
}

export function setHardwareAcceleration(value: unknown): void {
  if (typeof value === 'boolean') {
    store.set('hardwareAcceleration', value)
    changed()
  }
}

export function notifyStateChanged(): void {
  changed()
}

export function getAppState(launchAtStartup: boolean): AppState {
  return {
    instances: instances(),
    activeId: store.get('activeId'),
    lastActive: store.get('lastActive'),
    settings: {
      theme: store.get('theme'),
      closeToTray: store.get('closeToTray'),
      launchAtStartup,
      hardwareAcceleration: store.get('hardwareAcceleration')
    },
    permissions: store.get('permissions')
  }
}
