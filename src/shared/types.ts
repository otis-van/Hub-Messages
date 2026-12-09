/** A configured account of a service (e.g. a second WhatsApp number). */
export interface ServiceInstance {
  /** Unique id, also used as the session partition: `persist:<id>`. */
  id: string
  /** References ServiceDefinition.id in src/services. */
  serviceId: string
  /** Optional custom label; falls back to autoName, then the service name. */
  name?: string
  /** Account name read from the page (e.g. the Gmail address), used when there is no custom name. */
  autoName?: string
  enabled: boolean
  /** Don't show OS notifications for this service (badges still update). */
  muteNotifications?: boolean
  /** Silence all audio played by this service. */
  muteAudio?: boolean
  /** Unload the page after a while in the background to save memory (no notifications while asleep). */
  sleepWhenIdle?: boolean
}

/** Fields of an instance the user can edit from the shell. */
export type InstancePatch = Partial<Pick<ServiceInstance, 'name' | 'enabled' | 'muteNotifications' | 'muteAudio' | 'sleepWhenIdle'>>

/** 'space' is Ruota's Space Age look; it counts as dark for the OS and web pages. */
export type Theme = 'system' | 'light' | 'dark' | 'space'

export interface Settings {
  theme: Theme
  /** Windows/Linux: closing the window hides it to the tray. */
  closeToTray: boolean
  /** Start Hub (hidden in the tray) when the user logs in. */
  launchAtStartup: boolean
  /** Use the GPU to draw pages. Off saves a lot of memory; takes effect after a restart. */
  hardwareAcceleration: boolean
}

/** Device permissions Hub asks about, remembered per service instance. */
export type DevicePermission = 'camera' | 'microphone'
export type PermissionDecision = 'granted' | 'denied'
export type PermissionMap = Record<string, Partial<Record<DevicePermission, PermissionDecision>>>

export interface AppState {
  /** Accounts of the same service are always next to each other; services are in sidebar order. */
  instances: ServiceInstance[]
  activeId: string | null
  /** The account last shown for each service, keyed by service id. */
  lastActive: Record<string, string>
  settings: Settings
  /** Remembered camera/mic decisions, keyed by instance id. */
  permissions: PermissionMap
}

/** Unread state of one service instance. */
export interface BadgeCount {
  /** Messages / mentions addressed to the user. */
  direct: number
  /** "Something new" without a count (e.g. unread channels, muted chats). */
  indirect: number
}

export type BadgeMap = Record<string, BadgeCount>

/** A screen or window offered in the screen-share picker. */
export interface ScreenSource {
  id: string
  name: string
  /** PNG data URL thumbnail. */
  thumbnail: string
  kind: 'screen' | 'window'
}

export interface ScreenPickerRequest {
  requestId: number
  /** Label of the service asking, e.g. "Discord". */
  serviceLabel: string
  sources: ScreenSource[]
}

/** The API the main window preload exposes as `window.hub`. */
export interface HubApi {
  platform: NodeJS.Platform
  getState(): Promise<AppState>
  /** Main pushes the full state whenever it changes (settings, instances, permissions). */
  onState(cb: (state: AppState) => void): () => void

  setActive(id: string): Promise<void>
  /** Persist a new order of instances (drag & drop). */
  reorderInstances(ids: string[]): Promise<void>
  addInstance(serviceId: string): Promise<ServiceInstance | null>
  updateInstance(id: string, patch: InstancePatch): Promise<void>
  /** Asks for confirmation, then removes the account and deletes its local data. */
  removeInstance(id: string): Promise<boolean>
  /** Asks for confirmation, then clears cache/cookies/storage (logs out). */
  clearInstanceData(id: string): Promise<boolean>
  reloadInstance(id: string): Promise<void>
  resetPermissions(id: string): Promise<void>
  /** Show the native right-click menu for a sidebar icon. */
  showServiceMenu(id: string): void
  /** Buttons of the custom title bar (Windows and Linux). Close follows the minimize-to-tray setting. */
  windowControl(action: 'close' | 'minimize' | 'maximize'): Promise<void>

  setSettings(patch: Partial<Settings>): Promise<void>
  /** Quit and start Hub again (to apply the hardware acceleration setting). */
  restart(): Promise<void>

  /** Current unread counts, keyed by instance id. */
  getBadges(): Promise<BadgeMap>
  onBadges(cb: (badges: BadgeMap) => void): () => void
  /** Main asks the shell to show a service (shortcut, notification click...). */
  onActivate(cb: (instanceId: string) => void): () => void
  /** Main asks the shell to open the settings panel. */
  onOpenSettings(cb: () => void): () => void
  /** Main asks the shell to put a service to sleep (unload it) now. */
  onSleep(cb: (instanceId: string) => void): () => void
  /** Windows only: PNG data URL for the taskbar overlay badge, or null to clear. */
  setOverlayIcon(dataUrl: string | null, description: string): void

  onScreenPicker(cb: (req: ScreenPickerRequest) => void): () => void
  /** Answer a screen picker request with a source id, or null to cancel. */
  respondScreenPicker(requestId: number, sourceId: string | null): void
}

/** Payload a service page sends when it shows a web notification. */
export interface ServiceNotification {
  id: number
  title: string
  body?: string
  icon?: string
  silent?: boolean
}

export const partitionFor = (instanceId: string): string => `persist:${instanceId}`
