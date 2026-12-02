import { useState } from 'react'
import type { ScreenPickerRequest } from '@shared/types'
import { Button, Modal } from './ui'

interface Props {
  request: ScreenPickerRequest
  onDone(sourceId: string | null): void
}

/** Lets the user choose which screen or window a service may capture. */
export default function ScreenPicker({ request, onDone }: Props) {
  const [selected, setSelected] = useState<string | null>(null)
  const groups: ['screen' | 'window', string][] = [
    ['screen', 'Entire screen'],
    ['window', 'Windows']
  ]

  return (
    <Modal
      title={`${request.serviceLabel} wants to share your screen`}
      color="var(--pink)"
      onClose={() => onDone(null)}
      wide
    >
      <div className="space-y-5 p-5">
        {groups.map(([kind, label]) => {
          const items = request.sources.filter((s) => s.kind === kind)
          if (items.length === 0) return null
          return (
            <div key={kind}>
              <h3 className="label mb-3">{label}</h3>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                {items.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelected(s.id)}
                    onDoubleClick={() => onDone(s.id)}
                    aria-pressed={selected === s.id}
                    className={`card ${selected === s.id ? 'on' : ''}`}
                    style={{ alignItems: 'stretch', padding: 8 }}
                  >
                    <div
                      className="flex aspect-video items-center justify-center overflow-hidden"
                      style={{ border: '2px solid var(--ink)', borderRadius: 8, background: 'var(--surface-alt)' }}
                    >
                      {s.thumbnail ? (
                        <img src={s.thumbnail} alt="" className="h-full w-full object-contain" />
                      ) : (
                        <span className="label">No preview</span>
                      )}
                    </div>
                    <span className="truncate text-left text-xs font-bold">{s.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      <footer
        className="sticky bottom-0 flex justify-end gap-3 px-5 py-3"
        style={{ borderTop: 'var(--bw) solid var(--ink)', background: 'var(--surface-alt)' }}
      >
        <Button big onClick={() => onDone(null)}>
          Cancel
        </Button>
        <Button big variant="primary" disabled={!selected} onClick={() => onDone(selected)}>
          Share
        </Button>
      </footer>
    </Modal>
  )
}
