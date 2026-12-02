import { BrowserWindow, dialog } from 'electron'
import type { DevicePermission } from '@shared/types'
import { getPermission, instanceById, instanceLabel, setPermission } from './store'

const NOUN: Record<DevicePermission, string> = { camera: 'camera', microphone: 'microphone' }

/** Map Chromium media types to Hub's permission names. */
export function devicePermissionsFor(mediaTypes: readonly string[] | undefined): DevicePermission[] {
  const out = new Set<DevicePermission>()
  for (const t of mediaTypes ?? []) {
    if (t === 'video') out.add('camera')
    if (t === 'audio') out.add('microphone')
  }
  // Chromium sometimes omits mediaTypes; treat that as asking for both.
  if (out.size === 0) {
    out.add('microphone')
    out.add('camera')
  }
  return [...out]
}

// One dialog at a time; identical concurrent requests share the same answer.
let queue: Promise<unknown> = Promise.resolve()
const pending = new Map<string, Promise<boolean>>()

/**
 * Resolve a camera/microphone request: use remembered decisions, otherwise ask
 * the user with a native dialog (the first time), optionally remembering it.
 */
export function requestDevicePermission(instanceId: string, perms: DevicePermission[]): Promise<boolean> {
  const unknown = perms.filter((p) => !getPermission(instanceId, p))
  if (perms.some((p) => getPermission(instanceId, p) === 'denied')) return Promise.resolve(false)
  if (unknown.length === 0) return Promise.resolve(true)

  const key = `${instanceId}:${unknown.sort().join(',')}`
  const existing = pending.get(key)
  if (existing) return existing

  const run = queue.then(async () => {
    // Re-check: an earlier dialog in the queue may have answered this already.
    const still = unknown.filter((p) => !getPermission(instanceId, p))
    if (perms.some((p) => getPermission(instanceId, p) === 'denied')) return false
    if (still.length === 0) return true

    const instance = instanceById(instanceId)
    if (!instance) return false
    const label = instanceLabel(instance)
    const what = still.map((p) => NOUN[p]).join(' and ')
    const parent = BrowserWindow.getAllWindows().find((w) => w.isVisible() && !w.getParentWindow())
    const options: Electron.MessageBoxOptions = {
      type: 'question',
      title: 'Permission request',
      message: `${label} wants to use your ${what}.`,
      detail: 'This is usually for voice or video calls. You can change this later in Settings → Services.',
      buttons: ['Allow', 'Deny'],
      defaultId: 0,
      cancelId: 1,
      checkboxLabel: 'Remember my decision for this service',
      checkboxChecked: true,
      noLink: true
    }
    const { response, checkboxChecked } = parent
      ? await dialog.showMessageBox(parent, options)
      : await dialog.showMessageBox(options)
    const allowed = response === 0
    if (checkboxChecked) {
      for (const p of still) setPermission(instanceId, p, allowed ? 'granted' : 'denied')
    }
    return allowed
  })
  queue = run.catch(() => undefined)
  pending.set(key, run)
  void run.finally(() => pending.delete(key))
  return run
}

/**
 * Synchronous check used by navigator.permissions / enumerateDevices.
 * Electron can't report "prompt", only granted/denied. Reporting "denied" for an
 * undecided permission makes apps like Discord show "microphone blocked" without
 * ever calling getUserMedia, so only an explicit "Deny" is reported as denied;
 * the actual getUserMedia request still goes through the prompt above.
 */
export function hasDevicePermission(instanceId: string, mediaType: string | undefined): boolean {
  const notDenied = (p: DevicePermission): boolean => getPermission(instanceId, p) !== 'denied'
  if (mediaType === 'video') return notDenied('camera')
  if (mediaType === 'audio') return notDenied('microphone')
  return notDenied('camera') || notDenied('microphone')
}
