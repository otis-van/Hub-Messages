import { session, type Session, type WebContents } from 'electron'
import { CHROME_USER_AGENT, SEC_CH_UA } from './userAgent'
import { devicePermissionsFor, hasDevicePermission, requestDevicePermission } from './permissions'
import { pickScreenSource } from './screenPicker'
import { instanceById, instanceLabel } from './store'

/** Granted without asking. Notifications are controlled by the per-service mute instead. */
const ALWAYS_ALLOWED = new Set(['notifications', 'clipboard-sanitized-write', 'fullscreen', 'pointerLock'])

/** Maps each configured session back to the instance that owns it. */
const sessionOwners = new Map<Session, string>()

let getShell: () => WebContents | undefined = () => undefined

/** The shell's webContents hosts the screen-share picker. */
export function setShellProvider(fn: () => WebContents | undefined): void {
  getShell = fn
}

export function instanceIdForSession(s: Session): string | undefined {
  return sessionOwners.get(s)
}

export function sessionForInstance(instanceId: string): Session {
  return session.fromPartition(`persist:${instanceId}`)
}

/**
 * Prepare the persistent session for a service instance: Chrome user agent,
 * matching client hints, permission prompts and screen sharing.
 * Safe to call repeatedly.
 */
export function configureServiceSession(instanceId: string, partition: string): Session {
  const ses = session.fromPartition(partition)
  if (sessionOwners.has(ses)) return ses
  sessionOwners.set(ses, instanceId)

  ses.setUserAgent(CHROME_USER_AGENT)

  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = details.requestHeaders
    headers['User-Agent'] = CHROME_USER_AGENT
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === 'sec-ch-ua') headers[key] = SEC_CH_UA
    }
    callback({ requestHeaders: headers })
  })

  ses.setPermissionRequestHandler((_wc, permission, callback, details) => {
    if (ALWAYS_ALLOWED.has(permission)) return callback(true)
    if (permission === 'media') {
      const types = 'mediaTypes' in details ? details.mediaTypes : undefined
      void requestDevicePermission(instanceId, devicePermissionsFor(types)).then(callback, () => callback(false))
      return
    }
    // display-capture is handled by the display media handler below.
    callback(permission === 'display-capture')
  })

  ses.setPermissionCheckHandler((_wc, permission, _origin, details) => {
    if (ALWAYS_ALLOWED.has(permission)) return true
    if (permission === 'media') return hasDevicePermission(instanceId, details.mediaType)
    return false
  })

  // getDisplayMedia(): let the user pick a screen or window in the shell.
  ses.setDisplayMediaRequestHandler((_request, callback) => {
    const instance = instanceById(instanceId)
    const label = instance ? instanceLabel(instance) : 'A service'
    void pickScreenSource(getShell(), label)
      .then((source) => (source ? callback({ video: source }) : callback({})))
      .catch(() => callback({}))
  })

  return ses
}
