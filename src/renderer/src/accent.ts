/** Ruota-style pastel accent for each service (brand colours are too dark for ink-on-colour). */
const BY_SERVICE: Record<string, string> = {
  whatsapp: 'var(--lime)',
  telegram: 'var(--blue)',
  discord: 'var(--lilac)',
  instagram: 'var(--pink)',
  gmail: 'var(--orange)'
}

const FALLBACK = ['var(--yellow)', 'var(--mint)', 'var(--orange)', 'var(--green)']

export function accentFor(serviceId: string): string {
  if (BY_SERVICE[serviceId]) return BY_SERVICE[serviceId]
  let h = 0
  for (let i = 0; i < serviceId.length; i++) h = (h * 31 + serviceId.charCodeAt(i)) | 0
  return FALLBACK[Math.abs(h) % FALLBACK.length]
}
