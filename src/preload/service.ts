/**
 * Preload injected (by the main process) into every service <webview>.
 *
 * - Replaces the page's Notification API with a shim that forwards to native
 *   OS notifications and routes clicks back to the page.
 * - Runs the service's optional DOM unread reader.
 *
 * Runs sandboxed with contextIsolation; the page only sees `__hubBridge`.
 */
import { contextBridge, ipcRenderer } from 'electron'
import { DOM_READERS } from '../services/readers'
import type { BadgeCount, ServiceNotification } from '../shared/types'

type ClickHandler = (id: number) => void
let clickHandler: ClickHandler | null = null

ipcRenderer.on('notification:click', (_e, id: unknown) => {
  if (typeof id === 'number') clickHandler?.(id)
})

contextBridge.exposeInMainWorld('__hubBridge', {
  notify: (payload: ServiceNotification) => ipcRenderer.send('service:notify', payload),
  close: (id: number) => ipcRenderer.send('service:notify-close', id),
  onClick: (cb: ClickHandler) => {
    // First registration wins: that's our shim, installed before page scripts.
    if (!clickHandler) clickHandler = cb
  }
})

/** Runs in the page's main world, before any page script. Must be self-contained. */
function installNotificationShim(): void {
  type Bridge = {
    notify(p: unknown): void
    close(id: number): void
    onClick(cb: (id: number) => void): void
  }
  const w = window as unknown as { __hubBridge: Bridge; Notification: unknown }
  const bridge = w.__hubBridge
  const live = new Map<number, HubNotification>()
  let nextId = 1

  const toDataUrl = async (src: unknown): Promise<string | undefined> => {
    if (typeof src !== 'string' || !src) return undefined
    if (src.startsWith('data:image/')) return src.length < 2_000_000 ? src : undefined
    try {
      const res = await fetch(src)
      const blob = await res.blob()
      if (!blob.type.startsWith('image/') || blob.size > 1_000_000) return undefined
      return await new Promise<string | undefined>((resolve) => {
        const fr = new FileReader()
        fr.onload = () => resolve(typeof fr.result === 'string' ? fr.result : undefined)
        fr.onerror = () => resolve(undefined)
        fr.readAsDataURL(blob)
      })
    } catch {
      return undefined
    }
  }

  class HubNotification extends EventTarget {
    static get permission(): NotificationPermission {
      return 'granted'
    }
    static requestPermission(cb?: (p: NotificationPermission) => void): Promise<NotificationPermission> {
      cb?.('granted')
      return Promise.resolve('granted')
    }
    static get maxActions(): number {
      return 0
    }

    readonly title: string
    readonly body: string
    readonly tag: string
    readonly icon: string
    readonly data: unknown
    readonly silent: boolean
    onclick: ((e: Event) => void) | null = null
    onclose: ((e: Event) => void) | null = null
    onshow: ((e: Event) => void) | null = null
    onerror: ((e: Event) => void) | null = null
    private readonly hubId = nextId++

    constructor(title: string, options: NotificationOptions = {}) {
      super()
      this.title = String(title ?? '')
      this.body = String(options.body ?? '')
      this.tag = String(options.tag ?? '')
      this.icon = String(options.icon ?? '')
      this.data = options.data
      this.silent = Boolean(options.silent)
      live.set(this.hubId, this)
      void toDataUrl(this.icon).then((icon) => {
        bridge.notify({ id: this.hubId, title: this.title, body: this.body, icon, silent: this.silent })
        this.fire('show')
      })
    }

    close(): void {
      if (!live.delete(this.hubId)) return
      bridge.close(this.hubId)
      this.fire('close')
    }

    fire(type: 'click' | 'close' | 'show'): void {
      const event = new Event(type, { cancelable: true })
      const handler = this[`on${type}` as const]
      try {
        handler?.call(this, event)
      } catch (err) {
        console.error(err)
      }
      this.dispatchEvent(event)
    }

    /** Called when the native notification is clicked. */
    static clicked(id: number): void {
      const n = live.get(id)
      if (!n) return
      live.delete(id)
      n.fire('click')
    }
  }

  bridge.onClick((id) => HubNotification.clicked(id))

  Object.defineProperty(window, 'Notification', {
    value: HubNotification,
    writable: true,
    configurable: true
  })

  // Service-worker notifications (registration.showNotification) go the same way.
  if ('ServiceWorkerRegistration' in window) {
    const proto = ServiceWorkerRegistration.prototype
    proto.showNotification = function (title: string, options?: NotificationOptions) {
      new HubNotification(title, options)
      return Promise.resolve()
    }
    proto.getNotifications = () => Promise.resolve([])
  }
}

/**
 * Runs in the page's main world. Login pages (Discord, Instagram...) start a
 * background "conditional" passkey request on load to offer passkey autofill.
 * Chrome handles that silently, but in Electron on Windows it pops up the
 * "Windows Security" dialog. Report conditional mediation as unavailable and
 * leave such requests pending (the normal "user didn't pick a passkey" state).
 * Passkey sign-in the user starts explicitly still works.
 */
function suppressConditionalPasskeys(): void {
  const creds = navigator.credentials
  if (!creds || typeof creds.get !== 'function') return
  const PKC = (window as unknown as { PublicKeyCredential?: { isConditionalMediationAvailable?: unknown } })
    .PublicKeyCredential
  if (PKC) {
    Object.defineProperty(PKC, 'isConditionalMediationAvailable', {
      value: () => Promise.resolve(false),
      writable: true,
      configurable: true
    })
  }
  const originalGet = creds.get.bind(creds)
  Object.defineProperty(creds, 'get', {
    value: (options?: CredentialRequestOptions) => {
      if (options?.mediation === 'conditional' && options.publicKey) {
        return new Promise<null>((_resolve, reject) => {
          const signal = options.signal
          if (signal?.aborted) reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
          signal?.addEventListener('abort', () => reject(signal.reason ?? new DOMException('Aborted', 'AbortError')), {
            once: true
          })
        })
      }
      return originalGet(options)
    },
    writable: true,
    configurable: true
  })
}

for (const func of [installNotificationShim, suppressConditionalPasskeys]) {
  try {
    contextBridge.executeInMainWorld({ func })
  } catch (err) {
    console.error(`[hub] could not run ${func.name}`, err)
  }
}

// ---- DOM unread reader --------------------------------------------------

async function startDomReader(): Promise<void> {
  const info = (await ipcRenderer.invoke('service:info')) as { domReader?: string } | null
  const reader = info?.domReader ? DOM_READERS[info.domReader] : undefined
  if (!reader) return
  let last = ''
  setInterval(() => {
    let value: BadgeCount | null = null
    try {
      value = reader()
    } catch {
      value = null
    }
    const key = JSON.stringify(value)
    if (key === last) return
    last = key
    ipcRenderer.send('service:badge', value)
  }, 2000)
}

window.addEventListener('DOMContentLoaded', () => void startDomReader(), { once: true })
