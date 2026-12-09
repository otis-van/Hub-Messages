import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { AppState, BadgeMap, HubApi, ScreenPickerRequest } from '@shared/types'

function subscribe<T>(channel: string, cb: (value: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, value: T) => cb(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: HubApi = {
  platform: process.platform,
  getState: () => ipcRenderer.invoke('state:get'),
  onState: (cb) => subscribe<AppState>('state:update', cb),

  setActive: (id) => ipcRenderer.invoke('active:set', id),
  reorderInstances: (ids) => ipcRenderer.invoke('instances:reorder', ids),
  addInstance: (serviceId) => ipcRenderer.invoke('instance:add', serviceId),
  updateInstance: (id, patch) => ipcRenderer.invoke('instance:update', id, patch),
  removeInstance: (id) => ipcRenderer.invoke('instance:remove', id),
  clearInstanceData: (id) => ipcRenderer.invoke('instance:clear-data', id),
  reloadInstance: (id) => ipcRenderer.invoke('instance:reload', id),
  resetPermissions: (id) => ipcRenderer.invoke('instance:reset-permissions', id),
  showServiceMenu: (id) => ipcRenderer.send('instance:menu', id),
  windowControl: (action) => ipcRenderer.invoke('window:control', action),

  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  restart: () => ipcRenderer.invoke('app:restart'),

  getBadges: () => ipcRenderer.invoke('badges:get'),
  onBadges: (cb) => subscribe<BadgeMap>('badges:update', cb),
  onActivate: (cb) => subscribe<string>('service:activate', cb),
  onOpenSettings: (cb) => subscribe<void>('ui:open-settings', () => cb()),
  onSleep: (cb) => subscribe<string>('service:sleep', cb),
  setOverlayIcon: (dataUrl, description) => ipcRenderer.send('badges:overlay', dataUrl, description),

  onScreenPicker: (cb) => subscribe<ScreenPickerRequest>('screen-picker:open', cb),
  respondScreenPicker: (requestId, sourceId) => ipcRenderer.send('screen-picker:result', requestId, sourceId)
}

contextBridge.exposeInMainWorld('hub', api)
