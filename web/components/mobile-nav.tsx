'use client'

import { useEffect, useId, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, X } from 'lucide-react'
import { isActive, NAV_LINKS } from '@/components/nav-links'
import { ThemeToggle } from '@/components/theme-toggle'
import { LogoutButton } from '@/components/logout-button'
import type { Theme } from '@/lib/theme'

/**
 * Menu do mobile: painel em largura total por cima do conteúdo.
 * Some no tablet+ (md:hidden), onde a navegação fica no próprio header.
 */
export function MobileNav({ theme, email }: { theme: Theme; email?: string }) {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()
  const panelId = useId()

  // Fecha com Esc e trava o scroll da página enquanto aberto.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open])

  return (
    <div className="ml-auto md:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? 'Fechar menu' : 'Abrir menu'}
        className="rounded-lg p-2 text-ink-2 transition hover:bg-surface-2 hover:text-ink"
      >
        {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
      </button>

      {/* Sempre no DOM para animar; `inert` bloqueia foco/leitura quando fechado. */}
      <div
        id={panelId}
        inert={!open}
        aria-hidden={!open}
        className={`fixed inset-x-0 top-14 bottom-0 z-40 w-full overflow-y-auto bg-page transition-[translate,opacity] duration-300 ease-out motion-reduce:transition-none ${open ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0'
          }`}
      >
        <nav aria-label="Menu principal" className="flex flex-col gap-1 px-4 py-4">
          {NAV_LINKS.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href)
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                aria-current={active ? 'page' : undefined}
                className={`flex h-12 items-center gap-3 rounded-xl px-4 text-base transition ${active ? 'bg-surface-2 font-medium text-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
                  }`}
              >
                <Icon className="size-5" aria-hidden />
                {label}
              </Link>
            )
          })}
        </nav>
        <div className="flex flex-col gap-2 border-t border-line px-4 py-4">
          <ThemeToggle initial={theme} withLabel className="h-12 w-full justify-center rounded-xl" />
          <LogoutButton className="w-full" buttonClassName="h-12 rounded-xl" title={email} />
        </div>
      </div>
    </div>
  )
}
