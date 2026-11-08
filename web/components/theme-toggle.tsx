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
export function ThemeToggle({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial)
  const { label, icon: Icon } = META[theme]

  function cycle() {
    const next = NEXT[theme]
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
      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm md:px-2.5 text-ink-2 transition hover:bg-surface-2 hover:text-ink"
    >
      <Icon className="size-4" aria-hidden />
      <span className="hidden md:inline">{label}</span>
    </button>
  )
}
