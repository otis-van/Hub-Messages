import { ipcMain, nativeImage, Notification, type WebContents } from 'electron'
import { getService } from '@services/index'
import { instanceById } from './store'
import { instanceIdForSession } from './sessions'

/**
 * Native notifications forwarded from service pages. References are kept so
 * notifications aren't garbage-collected before the user clicks them
 * (otherwise clicks from the Windows Action Center are lost).
 */
const active = new Map<string, Notification>()
const MAX_KEPT = 100

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')

export function registerNotificationIpc(onClick: (instanceId: string) => void): void {
  ipcMain.on('service:notify', (event, payload: unknown) => {
    const sender = event.sender
    if (sender.getType() !== 'webview' || !payload || typeof payload !== 'object') return
    const instanceId = instanceIdForSession(sender.session)
    const instance = instanceId ? instanceById(instanceId) : undefined
    const service = instance ? getService(instance.serviceId) : undefined
    if (!instance || !service || !instance.enabled || instance.muteNotifications) return

    const p = payload as Record<string, unknown>
    if (typeof p.id !== 'number' || !Number.isInteger(p.id)) return
    if (!Notification.isSupported()) return

    let icon: Electron.NativeImage | undefined
    const iconUrl = str(p.icon, 2_000_000)
    if (iconUrl.startsWith('data:image/')) {
      const img = nativeImage.createFromDataURL(iconUrl)
      if (!img.isEmpty()) icon = img
    }

    const label = instance.name ?? service.name
    const notification = new Notification({
      title: str(p.title, 256) || label,
      subtitle: label, // macOS only
      body: str(p.body, 1024),
      icon,
      silent: p.silent === true
    })

    const key = `${instance.id}:${sender.id}:${p.id}`
    const forget = (): void => {
      active.delete(key)
    }
    notification.on('click', () => {
      forget()
      onClick(instance.id)
      if (!sender.isDestroyed()) sender.send('notification:click', p.id)
    })
    notification.on('close', forget)
    notification.on('failed', forget)

    active.set(key, notification)
    if (active.size > MAX_KEPT) {
      const oldest = active.keys().next().value
      if (oldest) active.delete(oldest)
    }
    notification.show()
  })

  ipcMain.on('service:notify-close', (event, id: unknown) => {
    const sender: WebContents = event.sender
    if (sender.getType() !== 'webview' || typeof id !== 'number') return
    const instanceId = instanceIdForSession(sender.session)
    const key = `${instanceId}:${sender.id}:${id}`
    active.get(key)?.close()
    active.delete(key)
  })
}
