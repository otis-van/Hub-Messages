/**
 * DOM unread readers, referenced by name from `badge.domReader` in index.ts.
 *
 * Each reader runs inside the service page (in the preload's isolated world, so
 * it can read the DOM but not page JavaScript) every few seconds. Return:
 *   - { direct, indirect } when the count could be read
 *     (direct = messages/mentions for you, indirect = "something new" dot)
 *   - null when the page isn't ready / the layout wasn't recognised, so the
 *     title-based count is used instead.
 *
 * Readers must only read unread indicators — never message content or credentials.
 */
import type { BadgeCount } from '../shared/types'

export type DomReader = () => BadgeCount | null

const toInt = (text: string | null | undefined): number => {
  const n = parseInt((text ?? '').replace(/[^\d]/g, ''), 10)
  return Number.isFinite(n) ? n : 0
}

export const DOM_READERS: Record<string, DomReader> = {
  telegram: () => {
    const list = document.querySelector('.chat-list')
    if (!list) return null
    // With chat folders, the first tab ("All chats") carries the unmuted total.
    const allTab = document.querySelector('.TabList .Tab:first-child .badge')
    if (allTab) return { direct: toInt(allTab.textContent), indirect: 0 }
    let direct = 0
    let indirect = 0
    list.querySelectorAll('.ChatBadge').forEach((el) => {
      const n = toInt(el.textContent)
      if (el.classList.contains('muted')) indirect += n > 0 ? 1 : 0
      else direct += n
    })
    return { direct, indirect }
  }
}
