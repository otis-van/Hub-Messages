import { desktopCapturer, ipcMain, type DesktopCapturerSource, type WebContents } from 'electron'
import type { ScreenPickerRequest } from '@shared/types'

let nextRequestId = 1
const pending = new Map<number, { sources: Map<string, DesktopCapturerSource>; resolve(s: DesktopCapturerSource | null): void }>()

/** Wire the shell's answers to pending picker requests. */
export function registerScreenPickerIpc(isShell: (wc: WebContents) => boolean): void {
  ipcMain.on('screen-picker:result', (e, requestId: unknown, sourceId: unknown) => {
    if (!isShell(e.sender) || typeof requestId !== 'number') return
    const req = pending.get(requestId)
    if (!req) return
    pending.delete(requestId)
    req.resolve(typeof sourceId === 'string' ? (req.sources.get(sourceId) ?? null) : null)
  })
}

/**
 * Ask the user which screen/window to share, using the picker UI in the shell.
 * Resolves null if cancelled. Choosing a source is the user's consent.
 */
export async function pickScreenSource(
  shell: WebContents | undefined,
  serviceLabel: string
): Promise<DesktopCapturerSource | null> {
  if (!shell || shell.isDestroyed()) return null
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: { width: 320, height: 180 },
    fetchWindowIcons: false
  })
  if (sources.length === 0) return null
  const requestId = nextRequestId++
  const request: ScreenPickerRequest = {
    requestId,
    serviceLabel,
    sources: sources.map((s) => ({
      id: s.id,
      name: s.name,
      thumbnail: s.thumbnail.isEmpty() ? '' : s.thumbnail.toDataURL(),
      kind: s.id.startsWith('screen:') ? 'screen' : 'window'
    }))
  }
  return new Promise((resolve) => {
    pending.set(requestId, { sources: new Map(sources.map((s) => [s.id, s])), resolve })
    shell.send('screen-picker:open', request)
    // Give up if the shell goes away while the picker is open.
    shell.once('destroyed', () => {
      if (pending.delete(requestId)) resolve(null)
    })
  })
}
