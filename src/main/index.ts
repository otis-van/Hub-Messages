import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, shell, type WebContents } from 'electron'
import { getService, isAllowedUrl } from '@services/index'
import { partitionFor } from '@shared/types'
import { groupByService, groupTarget } from '@shared/groups'
import {
  addInstance,
  getAppState,
  instanceById,
  instanceLabel,
  instances,
  removeInstanceFromStore,
  reorderInstances,
  resetPermissions,
  setActiveId,
  setAutoName,
  setCloseToTray,
  setHardwareAcceleration,
  setTheme,
  stateEvents,
  store,
  updateInstance
} from './store'
import { CHROME_USER_AGENT } from './userAgent'
import { configureServiceSession, instanceIdForSession, sessionForInstance, setShellProvider } from './sessions'
import { badges, parseTitleBadge, sanitizeBadge } from './badges'
import { registerNotificationIpc } from './notifications'
import { createTray, isLaunchAtStartup, launchedHidden, setLaunchAtStartup, type TrayController } from './tray'
import { renderIconPNG } from './iconArt'
import { registerScreenPickerIpc } from './screenPicker'

app.userAgentFallback = CHROME_USER_AGENT

// GPU drawing costs about 60 MB per open service in the GPU process. Chat pages don't need it,
// so it is off unless the user turns it on in Settings (must be decided before the app is ready).
if (!store.get('hardwareAcceleration')) app.disableHardwareAcceleration()

const isMac = process.platform === 'darwin'
let mainWindow: BrowserWindow | null = null
let tray: TrayController | null = null
let isQuitting = false

/** Live service webviews, keyed by instance id. */
const guests = new Map<string, WebContents>()

function openExternal(url: string): void {
  try {
    const { protocol } = new URL(url)
    if (protocol === 'https:' || protocol === 'http:' || protocol === 'mailto:') {
      void shell.openExternal(url)
    }
  } catch {
    /* ignore malformed URLs */
  }
}

function showWindow(): void {
  if (!mainWindow) {
    createWindow(true)
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function toggleWindow(): void {
  if (mainWindow?.isVisible() && mainWindow.isFocused()) mainWindow.hide()
  else showWindow()
}

function quit(): void {
  isQuitting = true
  app.quit()
}

const sendToShell = (channel: string, ...args: unknown[]): void => {
  if (mainWindow && !mainWindow.webContents.isDestroyed()) mainWindow.webContents.send(channel, ...args)
}

function activate(instanceId: string): void {
  setActiveId(instanceId)
  sendToShell('service:activate', instanceId)
}

// ---------------------------------------------------------------- services

/** Lock down a service <webview>, route foreign links outside, track its state. */
function setupGuest(contents: WebContents): void {
  const instanceId = instanceIdForSession(contents.session)
  const instance = instanceId ? instanceById(instanceId) : undefined
  const service = instance ? getService(instance.serviceId) : undefined

  const allowed = (url: string): boolean => (service ? isAllowedUrl(service, url) : false)

  contents.setWindowOpenHandler(({ url }) => {
    // Popups on the service's own domains (e.g. OAuth for Instagram/Facebook)
    // stay in the app; everything else goes to the default browser.
    if (allowed(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true,
          webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
        }
      }
    }
    // Some pages open a blank window first and set its address afterwards (to hide the referrer).
    // Open it hidden and send it on once the real address is known.
    if (url === '' || url === 'about:blank') {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          show: false,
          webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
        }
      }
    }
    openExternal(url)
    return { action: 'deny' }
  })

  contents.on('did-create-window', (win, { url }) => {
    if (url !== '' && url !== 'about:blank') return
    let done = false
    const giveUp = setTimeout(() => !win.isDestroyed() && win.destroy(), 30_000)
    win.webContents.on('did-start-navigation', (details) => {
      const next = details.url
      if (done || !details.isMainFrame || next === '' || next === 'about:blank') return
      done = true
      clearTimeout(giveUp)
      if (allowed(next)) {
        win.show()
        return
      }
      openExternal(next)
      setImmediate(() => !win.isDestroyed() && win.destroy())
    })
  })

  contents.on('will-navigate', (event, url) => {
    if (!allowed(url)) {
      event.preventDefault()
      openExternal(url)
    }
  })

  contents.on('before-input-event', (event, input) => {
    if (handleShortcut(input)) event.preventDefault()
  })

  if (!instance || !service) return
  guests.set(instance.id, contents)
  contents.setAudioMuted(instance.muteAudio === true)
  if (service.badge.title !== false) {
    contents.on('page-title-updated', (_e, title) => badges.setFromTitle(instance.id, parseTitleBadge(title)))
  }
  if (service.accountFromTitle) {
    // e.g. Gmail: "Inbox (3) - you@gmail.com - Gmail" names the account after its address.
    contents.on('page-title-updated', (_e, title) => {
      const email = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(title)?.[0]
      if (email) setAutoName(instance.id, email)
    })
  }
  contents.once('destroyed', () => {
    if (guests.get(instance.id) === contents) guests.delete(instance.id)
    badges.clear(instance.id)
  })
}

function reloadInstance(id: string): void {
  guests.get(id)?.reload()
}

async function confirm(message: string, detail: string, action: string): Promise<boolean> {
  const options: Electron.MessageBoxOptions = {
    type: 'warning',
    message,
    detail,
    buttons: [action, 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  }
  const { response } = mainWindow ? await dialog.showMessageBox(mainWindow, options) : await dialog.showMessageBox(options)
  return response === 0
}

async function wipeSession(id: string): Promise<void> {
  const ses = sessionForInstance(id)
  await Promise.allSettled([ses.clearStorageData(), ses.clearCache(), ses.clearAuthCache()])
}

/** Log out: clear cookies, storage and cache, then reload. */
async function clearInstanceData(id: string): Promise<boolean> {
  const instance = instanceById(id)
  if (!instance) return false
  const ok = await confirm(
    `Clear data and log out of ${instanceLabel(instance)}?`,
    'This deletes cookies, local storage and cache for this account. You will need to log in again.',
    'Clear & log out'
  )
  if (!ok) return false
  await wipeSession(id)
  badges.clear(id)
  guests.get(id)?.reloadIgnoringCache()
  return true
}

async function removeInstance(id: string): Promise<boolean> {
  const instance = instanceById(id)
  if (!instance) return false
  const ok = await confirm(
    `Remove ${instanceLabel(instance)}?`,
    'The account is logged out and its local data is deleted from this computer.',
    'Remove'
  )
  if (!ok) return false
  removeInstanceFromStore(id) // the shell unmounts the webview on the next state update
  badges.clear(id)
  await wipeSession(id)
  return true
}

function showServiceMenu(id: string): void {
  const instance = instanceById(id)
  if (!instance || !mainWindow) return
  const menu = Menu.buildFromTemplate([
    { label: instanceLabel(instance), enabled: false },
    { type: 'separator' },
    { label: 'Reload', click: () => reloadInstance(id) },
    {
      // The shell unloads the page; opening the service wakes it up again.
      label: 'Sleep now',
      enabled: guests.has(id) && store.get('activeId') !== id,
      click: () => sendToShell('service:sleep', id)
    },
    {
      label: 'Mute notifications',
      type: 'checkbox',
      checked: instance.muteNotifications === true,
      click: (item) => updateInstance(id, { muteNotifications: item.checked })
    },
    {
      label: 'Mute audio',
      type: 'checkbox',
      checked: instance.muteAudio === true,
      click: (item) => updateInstance(id, { muteAudio: item.checked })
    },
    { label: 'Disable', click: () => updateInstance(id, { enabled: false }) },
    { label: 'Settings…', click: () => sendToShell('ui:open-settings') },
    { type: 'separator' },
    { label: 'Clear cache & log out…', click: () => void clearInstanceData(id) },
    { label: 'Remove…', click: () => void removeInstance(id) }
  ])
  menu.popup({ window: mainWindow })
}

// --------------------------------------------------------------- shortcuts

/** One entry per service with an enabled account, in sidebar order: the account its icon opens. */
function enabledServiceTargets() {
  return groupByService(instances())
    .map((g) => groupTarget(g, store.get('lastActive')))
    .filter((i) => i !== undefined)
}

/** Global in-app shortcuts. Returns true if the key was handled. */
function handleShortcut(input: Electron.Input): boolean {
  if (input.type !== 'keyDown') return false
  const mod = isMac ? input.meta : input.control
  const enabled = instances().filter((i) => i.enabled)

  if (input.control && input.code === 'Tab' && enabled.length > 0) {
    const current = enabled.findIndex((i) => i.id === store.get('activeId'))
    const step = input.shift ? -1 : 1
    activate(enabled[(current + step + enabled.length) % enabled.length].id)
    return true
  }
  if (!mod || input.alt) return false

  // Ctrl/Cmd+1..9 picks a service (its last-used account); Ctrl+Tab steps through every account.
  const digit = /^Digit([1-9])$/.exec(input.code)
  if (digit && !input.shift) {
    const target = enabledServiceTargets()[Number(digit[1]) - 1]
    if (target) activate(target.id)
    return true
  }
  if (input.code === 'KeyR') {
    const id = store.get('activeId')
    if (id) {
      const guest = guests.get(id)
      if (input.shift) guest?.reloadIgnoringCache()
      else guest?.reload()
    }
    return true
  }
  if (input.code === 'Comma') {
    showWindow()
    sendToShell('ui:open-settings')
    return true
  }
  return false
}

// -------------------------------------------------------------------- state

function enabledInstanceIds(): Set<string> {
  return new Set(
    instances()
      .filter((i) => i.enabled)
      .map((i) => i.id)
  )
}

/** Push unread state to the shell, tray, and dock/taskbar. */
function publishBadges(): void {
  const total = badges.total(enabledInstanceIds())
  sendToShell('badges:update', badges.snapshot())
  tray?.setUnread(total)
  if (isMac) {
    app.dock?.setBadge(total.direct ? String(total.direct) : total.indirect ? '•' : '')
  } else if (process.platform === 'linux') {
    app.setBadgeCount(total.direct)
  }
  // Windows overlay icon is drawn by the renderer (canvas) and sent back.
}

/** Space Age is a dark theme as far as the OS and the web pages are concerned. */
function nativeThemeSource(): 'system' | 'light' | 'dark' {
  const theme = store.get('theme')
  return theme === 'space' ? 'dark' : theme
}

/** Apply state to everything that depends on it and notify the shell. */
function publishState(): void {
  nativeTheme.themeSource = nativeThemeSource()
  for (const inst of instances()) guests.get(inst.id)?.setAudioMuted(inst.muteAudio === true)
  sendToShell('state:update', getAppState(isLaunchAtStartup()))
  tray?.refresh()
  publishBadges()
  buildMenu()
}

// ------------------------------------------------------------------- window

function createWindow(forceShow = false): void {
  const bounds = store.get('windowBounds')
  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 640,
    minHeight: 480,
    show: false,
    title: 'Hub',
    icon: isMac ? undefined : nativeImage.createFromBuffer(renderIconPNG(256)),
    backgroundColor: store.get('theme') === 'space' ? '#050806' : nativeTheme.shouldUseDarkColors ? '#1d1d21' : '#f4e9d2',
    autoHideMenuBar: true,
    // Windows and Linux: the shell draws its own Ruota-style title bar. macOS keeps its native one.
    frame: isMac,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      backgroundThrottling: false
    }
  })
  if (bounds.maximized) mainWindow.maximize()

  const startHidden = !forceShow && launchedHidden()
  mainWindow.once('ready-to-show', () => {
    if (!startHidden) mainWindow?.show()
  })

  const saveBounds = (): void => {
    if (!mainWindow || mainWindow.isMinimized()) return
    const maximized = mainWindow.isMaximized()
    store.set(
      'windowBounds',
      maximized ? { ...store.get('windowBounds'), maximized } : { ...mainWindow.getBounds(), maximized }
    )
  }

  mainWindow.on('close', (event) => {
    saveBounds()
    // Hide instead of quitting so services keep receiving messages.
    if (!isQuitting && (isMac || store.get('closeToTray'))) {
      event.preventDefault()
      mainWindow?.hide()
    }
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  const host = mainWindow.webContents
  const servicePreload = join(__dirname, '../preload/service.js')

  // Enforce safe settings on every <webview> the renderer tries to create.
  host.on('will-attach-webview', (event, webPreferences, params) => {
    const partition = params.partition ?? ''
    const instanceId = partition.startsWith('persist:') ? partition.slice('persist:'.length) : ''
    const instance = instanceById(instanceId)
    const service = instance ? getService(instance.serviceId) : undefined
    if (
      !instance ||
      !instance.enabled ||
      !service ||
      partition !== partitionFor(instance.id) ||
      !isAllowedUrl(service, params.src)
    ) {
      event.preventDefault()
      return
    }
    // Only our own preload, never one supplied by the renderer.
    webPreferences.preload = servicePreload
    webPreferences.nodeIntegration = false
    webPreferences.nodeIntegrationInSubFrames = false
    webPreferences.contextIsolation = true
    webPreferences.sandbox = true
    webPreferences.webSecurity = true
    webPreferences.allowRunningInsecureContent = false
    // Keep timers running in hidden services so messages keep arriving.
    webPreferences.backgroundThrottling = false
    configureServiceSession(instance.id, partition)
  })
  host.on('did-attach-webview', (_event, guest) => setupGuest(guest))
  host.on('before-input-event', (event, input) => {
    if (handleShortcut(input)) event.preventDefault()
  })

  // The shell itself never navigates away or opens windows.
  host.setWindowOpenHandler(({ url }) => {
    openExternal(url)
    return { action: 'deny' }
  })
  host.on('will-navigate', (event) => event.preventDefault())

  if (process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function buildMenu(): void {
  const mod = isMac ? 'Cmd' : 'Ctrl'
  // Accelerators are shown for discoverability; handleShortcut() does the work
  // so they also fire while a service webview has focus.
  const shown = (accelerator: string) => ({ accelerator, registerAccelerator: false })
  const serviceItems: Electron.MenuItemConstructorOptions[] = groupByService(instances())
    .filter((g) => g.instances.some((i) => i.enabled))
    .slice(0, 9)
    .map((g, idx) => ({
      label: getService(g.serviceId)?.name ?? g.serviceId,
      ...shown(`${mod}+${idx + 1}`),
      click: () => {
        const target = groupTarget(g, store.get('lastActive'))
        if (target) activate(target.id)
      }
    }))

  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    { role: 'editMenu' },
    {
      label: 'Services',
      submenu: [
        ...serviceItems,
        { type: 'separator' },
        {
          label: 'Reload current service',
          ...shown(`${mod}+R`),
          click: () => {
            const id = store.get('activeId')
            if (id) reloadInstance(id)
          }
        },
        { label: 'Settings…', ...shown(`${mod}+,`), click: () => sendToShell('ui:open-settings') }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'togglefullscreen' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'toggleDevTools', label: 'Toggle Shell DevTools' }
      ]
    },
    { role: 'windowMenu' },
    ...(!isMac
      ? [
          { label: 'Help', submenu: [{ label: 'About Hub', click: () => app.showAboutPanel() }] },
          { label: 'Quit Hub', accelerator: 'Ctrl+Q', click: quit }
        ]
      : [])
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// ---------------------------------------------------------------------- IPC

const isShell = (sender: WebContents): boolean => sender === mainWindow?.webContents
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

function registerIpc(): void {
  /** Register a handler that only the shell window may call. */
  const shellHandle = (channel: string, fn: (...args: unknown[]) => unknown): void => {
    ipcMain.handle(channel, (e, ...args) => (isShell(e.sender) ? fn(...args) : undefined))
  }

  shellHandle('state:get', () => getAppState(isLaunchAtStartup()))
  shellHandle('active:set', (id) => setActiveId(id))
  shellHandle('instances:reorder', (ids) => reorderInstances(ids))
  shellHandle('instance:add', (serviceId) => addInstance(serviceId))
  shellHandle('instance:update', (id, patch) => void updateInstance(id, patch))
  shellHandle('instance:remove', (id) => removeInstance(str(id)))
  shellHandle('instance:clear-data', (id) => clearInstanceData(str(id)))
  shellHandle('instance:reload', (id) => reloadInstance(str(id)))
  shellHandle('instance:reset-permissions', (id) => {
    if (instanceById(str(id))) resetPermissions(str(id))
  })
  shellHandle('settings:set', (patch) => {
    if (!patch || typeof patch !== 'object') return
    const p = patch as Record<string, unknown>
    if ('theme' in p) setTheme(p.theme)
    if ('closeToTray' in p) setCloseToTray(p.closeToTray)
    if ('hardwareAcceleration' in p) setHardwareAcceleration(p.hardwareAcceleration)
    if (typeof p.launchAtStartup === 'boolean') {
      setLaunchAtStartup(p.launchAtStartup)
      publishState()
    }
  })
  shellHandle('app:restart', () => {
    app.relaunch()
    quit()
  })
  shellHandle('badges:get', () => badges.snapshot())
  shellHandle('window:control', (action) => {
    if (!mainWindow) return
    if (action === 'close') mainWindow.close()
    else if (action === 'minimize') mainWindow.minimize()
    else if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize()
      else mainWindow.maximize()
    }
  })

  ipcMain.on('instance:menu', (e, id: unknown) => {
    if (isShell(e.sender)) showServiceMenu(str(id))
  })
  ipcMain.on('badges:overlay', (e, dataUrl: unknown, description: unknown) => {
    if (!isShell(e.sender) || process.platform !== 'win32' || !mainWindow) return
    const desc = typeof description === 'string' ? description.slice(0, 100) : ''
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/png;base64,') && dataUrl.length < 200_000) {
      mainWindow.setOverlayIcon(nativeImage.createFromDataURL(dataUrl), desc)
    } else {
      mainWindow.setOverlayIcon(null, '')
    }
  })

  // ---- From service webviews ----
  ipcMain.handle('service:info', (e) => {
    if (e.sender.getType() !== 'webview') return null
    const id = instanceIdForSession(e.sender.session)
    const instance = id ? instanceById(id) : undefined
    const service = instance ? getService(instance.serviceId) : undefined
    return service ? { domReader: service.badge.domReader } : null
  })
  ipcMain.on('service:badge', (e, value: unknown) => {
    if (e.sender.getType() !== 'webview') return
    const id = instanceIdForSession(e.sender.session)
    if (id) badges.setFromDom(id, sanitizeBadge(value))
  })

  registerNotificationIpc((instanceId) => {
    showWindow()
    activate(instanceId)
  })
  registerScreenPickerIpc(isShell)
}

// ---------------------------------------------------------------- lifecycle

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', showWindow)

  void app.whenReady().then(() => {
    // The dev build (electron.exe) gets its own id: Windows may create a Start menu shortcut for it
    // (for notifications), and one with the real id would give the installed app Electron's icon.
    if (process.platform === 'win32') app.setAppUserModelId(app.isPackaged ? 'com.hub.app' : 'com.hub.app.dev')
    app.setAboutPanelOptions({
      applicationName: 'Hub',
      applicationVersion: app.getVersion(),
      copyright: 'Copyright © 2026 Hub contributors',
      credits: 'All your messaging web apps in one window. Uses only the official web clients.',
      iconPath: app.isPackaged ? undefined : join(__dirname, '../../build/icon.png')
    })
    nativeTheme.themeSource = nativeThemeSource()
    setShellProvider(() => mainWindow?.webContents)
    buildMenu()
    registerIpc()
    badges.on('change', publishBadges)
    stateEvents.on('change', publishState)
    tray = createTray({ show: showWindow, toggle: toggleWindow, quit, onSettingsChanged: publishState })
    createWindow()
    app.on('activate', showWindow)
  })

  app.on('before-quit', () => {
    isQuitting = true
  })

  app.on('window-all-closed', () => {
    if (!isMac) app.quit()
  })
}
