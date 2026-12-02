const icons = import.meta.glob('../../services/icons/*.svg', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>

export function iconUrl(file: string): string | undefined {
  return icons[`../../services/icons/${file}`]
}
