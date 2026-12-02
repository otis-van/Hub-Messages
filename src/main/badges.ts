import { EventEmitter } from 'node:events'
import type { BadgeCount, BadgeMap } from '@shared/types'

/** Parse "(3) WhatsApp", "WhatsApp (3)", "• Discord | #general" style titles. */
export function parseTitleBadge(title: string): BadgeCount {
  const m = title.match(/\((\d{1,5})\+?\)/)
  const direct = m ? parseInt(m[1], 10) : 0
  const indirect = !direct && /^\s*[•●*]/.test(title) ? 1 : 0
  return { direct, indirect }
}

const clamp = (n: unknown): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(99_999, Math.floor(n))) : 0

/** Validate a badge coming from a (untrusted) service preload. */
export function sanitizeBadge(input: unknown): BadgeCount | null {
  if (!input || typeof input !== 'object') return null
  const { direct, indirect } = input as Record<string, unknown>
  return { direct: clamp(direct), indirect: clamp(indirect) }
}

interface Entry {
  title?: BadgeCount
  dom?: BadgeCount | null
}

/** Collects unread state per instance and emits 'change' with the merged map. */
class BadgeRegistry extends EventEmitter {
  private entries = new Map<string, Entry>()

  setFromTitle(instanceId: string, badge: BadgeCount): void {
    this.update(instanceId, { title: badge })
  }

  setFromDom(instanceId: string, badge: BadgeCount | null): void {
    this.update(instanceId, { dom: badge })
  }

  clear(instanceId: string): void {
    if (this.entries.delete(instanceId)) this.emit('change', this.snapshot())
  }

  /** Effective badge per instance: DOM reader wins when it produced a value. */
  snapshot(): BadgeMap {
    const out: BadgeMap = {}
    for (const [id, e] of this.entries) {
      const b = e.dom ?? e.title
      if (b && (b.direct || b.indirect)) out[id] = b
    }
    return out
  }

  total(onlyIds?: Set<string>): BadgeCount {
    let direct = 0
    let indirect = 0
    for (const [id, b] of Object.entries(this.snapshot())) {
      if (onlyIds && !onlyIds.has(id)) continue
      direct += b.direct
      indirect += b.indirect
    }
    return { direct, indirect }
  }

  private update(instanceId: string, patch: Entry): void {
    const before = JSON.stringify(this.snapshot()[instanceId] ?? null)
    this.entries.set(instanceId, { ...this.entries.get(instanceId), ...patch })
    if (JSON.stringify(this.snapshot()[instanceId] ?? null) !== before) this.emit('change', this.snapshot())
  }
}

export const badges = new BadgeRegistry()
