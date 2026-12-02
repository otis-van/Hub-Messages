import { useEffect } from 'react'
import type { Theme } from '@shared/types'

/**
 * Apply the theme setting to <html>: `data-theme` is light, dark or space
 * (following the OS for "system"), and the `dark` class is set for dark and space.
 */
export function useTheme(theme: Theme | undefined): void {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const t = theme ?? 'system'
      const look = t === 'system' ? (media.matches ? 'dark' : 'light') : t
      const root = document.documentElement
      root.dataset.theme = look
      root.classList.toggle('dark', look !== 'light')
      root.style.colorScheme = look === 'light' ? 'light' : 'dark'
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme])
}
