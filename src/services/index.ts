/**
 * Service catalog — the single place where supported web apps are defined.
 *
 * To add a new service, append an entry to SERVICES and drop an SVG icon into
 * ./icons/<icon>. No core code needs to change.
 */

export interface BadgeStrategy {
  /**
   * Parse the page title, e.g. "(3) WhatsApp" -> 3 unread, "• Discord" -> unread dot.
   * Default: true.
   */
  title?: boolean
  /**
   * Name of a DOM reader in ./readers.ts, run inside the service page every few
   * seconds. When it returns a value it takes precedence over the title.
   */
  domReader?: string
}

export interface ServiceDefinition {
  /** Stable id, used in partitions and settings. Never change it once shipped. */
  id: string
  name: string
  url: string
  /** File name inside src/services/icons. */
  icon: string
  /** Brand color used for the active indicator / fallback icon. */
  color: string
  badge: BadgeStrategy
  /**
   * Hostnames (and their subdomains) the service may navigate to inside the app.
   * Any other link opens in the system browser.
   */
  allowedHosts: string[]
  /** Whether more than one account of this service can be added. */
  allowMultiple?: boolean
  /** Name each account after the email address shown in the page title (e.g. Gmail). */
  accountFromTitle?: boolean
}

export const SERVICES: ServiceDefinition[] = [
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    url: 'https://web.whatsapp.com',
    icon: 'whatsapp.svg',
    color: '#25D366',
    badge: { title: true },
    allowedHosts: ['whatsapp.com', 'whatsapp.net'],
    allowMultiple: true
  },
  {
    id: 'telegram',
    name: 'Telegram',
    url: 'https://web.telegram.org/a/',
    icon: 'telegram.svg',
    color: '#2AABEE',
    badge: { title: true, domReader: 'telegram' },
    allowedHosts: ['web.telegram.org'],
    allowMultiple: true
  },
  {
    id: 'discord',
    name: 'Discord',
    url: 'https://discord.com/app',
    icon: 'discord.svg',
    color: '#5865F2',
    badge: { title: true },
    allowedHosts: ['discord.com', 'discordapp.com', 'hcaptcha.com'],
    allowMultiple: true
  },
  {
    id: 'instagram',
    name: 'Instagram',
    url: 'https://www.instagram.com/direct/inbox/',
    icon: 'instagram.svg',
    color: '#E1306C',
    badge: { title: true },
    allowedHosts: ['instagram.com', 'facebook.com'],
    allowMultiple: true
  },
  {
    id: 'gmail',
    name: 'Gmail',
    url: 'https://mail.google.com/mail/u/0/',
    icon: 'gmail.svg',
    color: '#EA4335',
    // Title looks like "Inbox (3) - you@gmail.com - Gmail".
    badge: { title: true },
    accountFromTitle: true,
    allowedHosts: ['google.com', 'gmail.com', 'googleusercontent.com', 'gstatic.com'],
    allowMultiple: true
  }
]

export function getService(id: string): ServiceDefinition | undefined {
  return SERVICES.find((s) => s.id === id)
}

/** True if `url` is on one of the service's allowed hosts (or a subdomain of one). */
export function isAllowedUrl(service: ServiceDefinition, url: string): boolean {
  let host: string
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' && u.protocol !== 'blob:' && u.protocol !== 'about:') return false
    if (u.protocol !== 'https:') return true
    host = u.hostname
  } catch {
    return false
  }
  return service.allowedHosts.some((h) => host === h || host.endsWith('.' + h))
}
