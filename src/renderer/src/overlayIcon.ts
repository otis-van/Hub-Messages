import type { BadgeCount } from '@shared/types'

/** Draw the Windows taskbar overlay badge in Ruota's style: red circle, ink outline, ink count. */
export function drawOverlayIcon(total: BadgeCount): string | null {
  if (!total.direct && !total.indirect) return null
  const size = 32
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const line = 3
  const r = (total.direct ? size / 2 : size / 3) - line / 2
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2)
  ctx.fillStyle = total.direct ? '#ff5c5c' : '#ffd23f'
  ctx.fill()
  ctx.lineWidth = line
  ctx.strokeStyle = '#111111'
  ctx.stroke()

  if (total.direct) {
    const text = total.direct > 99 ? '99+' : String(total.direct)
    ctx.fillStyle = '#111111'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `bold ${text.length >= 3 ? 11 : text.length === 2 ? 15 : 18}px "Space Mono", monospace`
    ctx.fillText(text, size / 2, size / 2 + 1)
  }
  return canvas.toDataURL('image/png')
}
