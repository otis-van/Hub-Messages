import { app, Menu, nativeImage, Tray, type NativeImage } from 'electron'
import type { BadgeCount } from '@shared/types'
import { renderIconPNG } from './iconArt'
import { setCloseToTray, store } from './store'

const isMac = process.platform === 'darwin'

function trayImage(dot: boolean): NativeImage {
  const base = 16
  const img = nativeImage.createFromBuffer(renderIconPNG(base, { dot, template: isMac }), { scaleFactor: 1 })
  img.addRepresentation({ scaleFactor: 2, buffer: renderIconPNG(base * 2, { dot, template: isMac }) })
  if (isMac) img.setTemplateImage(true)
  return img
}

export interface TrayController {
  setUnread(total: BadgeCount): void
  /** Rebuild the menu after settings changed elsewhere. */
  refresh(): void
}

export function createTray(actions: { show(): void; toggle(): void; quit(): void; onSettingsChanged(): void }): TrayController {
  const images = { normal: trayImage(false), unread: trayImage(true) }
  const tray = new Tray(images.normal)
  let unread: BadgeCount = { direct: 0, indirect: 0 }

  const buildMenu = (): void => {
    const status = unread.direct
      ? `${unread.direct} unread message${unread.direct === 1 ? '' : 's'}`
      : unread.indirect
        ? 'New activity'
        : 'No unread messages'
        tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Show Hub', click: actions.show },
        { label: status, enabled: false },
        { type: 'separator' },
        ...(!isMac
          ? [
              {
                label: 'Minimize to tray on close',
                type: 'checkbox' as const,
                checked: store.get('closeToTray'),
                click: (item: Electron.MenuItem) => setCloseToTray(item.checked)
              }
            ]
          : []),
        {
          label: 'Launch at startup',
          type: 'checkbox',
          checked: isLaunchAtStartup(),
          click: (item) => {
            setLaunchAtStartup(item.checked)
            actions.onSettingsChanged()
          }
        },
        { type: 'separator' },
        { label: 'Quit Hub', click: actions.quit }
      ])
    )
  }

  tray.setToolTip('Hub')
  // Left click toggles the window on Windows/Linux; macOS opens the menu.
  if (!isMac) tray.on('click', actions.toggle)
  buildMenu()

  return {
    setUnread(total) {
      unread = total
      const hasUnread = total.direct > 0 || total.indirect > 0
      tray.setImage(hasUnread ? images.unread : images.normal)
      tray.setToolTip(total.direct ? `Hub — ${total.direct} unread` : 'Hub')
      if (isMac) tray.setTitle(total.direct ? String(total.direct) : '')
      buildMenu()
    },
    refresh: buildMenu
  }
}

/** Register/unregister Hub as a login item. Started at login => start hidden in the tray. */
export function setLaunchAtStartup(enabled: boolean): void {
  if (!app.isPackaged) {
    // In dev, the login item would point at the bare Electron binary.
    console.warn('[hub] launch at startup only takes effect in the packaged app')
  }
  app.setLoginItemSettings({ openAtLogin: enabled, args: ['--hidden'] })
}

export function isLaunchAtStartup(): boolean {
  return app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin
}

export function launchedHidden(): boolean {
  return process.argv.includes('--hidden') || app.getLoginItemSettings().wasOpenedAtLogin === true
}
