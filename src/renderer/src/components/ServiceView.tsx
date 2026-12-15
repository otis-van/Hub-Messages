import { useEffect, useRef, useState } from 'react'
import { getService } from '@services/index'
import { partitionFor, type ServiceInstance } from '@shared/types'
import { accountLabel } from '../labels'

interface Props {
  instance: ServiceInstance
  active: boolean
}

/**
 * One persistent <webview> per service instance. Inactive views are hidden
 * with `visibility: hidden` (never unmounted) so they keep running.
 */
export default function ServiceView({ instance, active }: Props) {
  const service = getService(instance.serviceId)
  const ref = useRef<Electron.WebviewTag>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // The initial URL must never change after mount, or the view would reload.
  const [src] = useState(service?.url ?? 'about:blank')

  useEffect(() => {
    const wv = ref.current
    if (!wv) return
    const onReady = () => setLoading(false)
    const onFail = (e: Electron.DidFailLoadEvent) => {
      // -3 = ERR_ABORTED (normal during redirects); ignore subframe failures.
      if (e.errorCode === -3 || !e.isMainFrame) return
      setLoading(false)
      setError(`${e.errorDescription || 'Failed to load'} (${e.errorCode})`)
    }
    wv.addEventListener('dom-ready', onReady)
    wv.addEventListener('did-fail-load', onFail)
    return () => {
      wv.removeEventListener('dom-ready', onReady)
      wv.removeEventListener('did-fail-load', onFail)
    }
  }, [])

  if (!service) return null
  const label = accountLabel(instance)

  const retry = () => {
    setError(null)
    setLoading(true)
    ref.current?.reload()
  }

  return (
    <div
      className="absolute inset-0"
      style={{ visibility: active ? 'visible' : 'hidden', zIndex: active ? 1 : 0 }}
      aria-hidden={!active}
    >
      {/* allowpopups must be a string: React drops a bare `true` on this attribute, and then
          Chromium blocks every link that opens a new window before the main process sees it. */}
      <webview ref={ref} src={src} partition={partitionFor(instance.id)} allowpopups={'true' as never} className="h-full w-full" />
      {(loading || error) && (
        <div className="overlay">
          {error ? (
            <div className="empty-card boxed">
              <span className="title" style={{ fontSize: 22 }}>
                Couldn&apos;t load {label}
              </span>
              <p className="pixel" style={{ margin: 0, fontSize: 12, color: 'var(--red-text)' }}>
                {error}
              </p>
              <button type="button" className="btn" onClick={retry}>
                Try again
              </button>
            </div>
          ) : (
            <>
              <span className="title" style={{ fontSize: 22 }}>
                Loading {label}…
              </span>
              <div className="progress busy" style={{ width: 220 }} role="progressbar" aria-label={`Loading ${label}`}>
                <div className="progress-fill" />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
