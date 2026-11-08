'use client'

import { useState } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { THEME_COOKIE, THEME_MAX_AGE, themeAttr, type Theme } from '@/lib/theme'

const NEXT: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' }
const META: Record<Theme, { label: string; icon: typeof Sun }> = {
  system: { label: 'Sistema', icon: Monitor },
  light: { label: 'Claro', icon: Sun },
  dark: { label: 'Escuro', icon: Moon },
}

/** Alterna sistema → claro → escuro e salva no cookie `theme`. */
export function ThemeToggle({
  initial,
  withLabel = false,
  className = '',
}: {
  initial: Theme
  withLabel?: boolean
  className?: string
}) {
  const [theme, setTheme] = useState<Theme>(initial)
  const { label, icon: Icon } = META[theme]

  function cycle() {
    const current = (document.documentElement.dataset.theme as Theme | undefined) ?? 'system'
    const next = NEXT[current]
    setTheme(next)

    const attr = themeAttr(next)
    if (attr) document.documentElement.dataset.theme = attr
    else delete document.documentElement.dataset.theme

    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=${THEME_MAX_AGE}; samesite=lax`
  }

  return (
    <button
      type="button"
      onClick={cycle}
      title={`Tema: ${label} (clique para trocar)`}
      aria-label={`Tema: ${label}. Clique para trocar`}
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 text-sm text-ink-2 transition hover:bg-surface-2 hover:text-ink ${className || 'py-1.5'}`}
    >
      <Icon className="size-4" aria-hidden />
      <span className={withLabel ? '' : 'hidden md:inline'}>{label}</span>
    </button>
  )
}
