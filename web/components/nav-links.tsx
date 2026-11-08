'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutDashboard, Settings, type LucideIcon } from 'lucide-react'

export const NAV_LINKS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/', label: 'Painel', icon: LayoutDashboard },
  { href: '/configuracoes', label: 'Configurações', icon: Settings },
]

export function isActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname.startsWith(href)
}

export function NavLinks() {
  const pathname = usePathname()
  return (
    <nav className="hidden items-center gap-1 md:ml-auto md:flex">
      {NAV_LINKS.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href)
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm whitespace-nowrap transition ${active ? 'bg-surface-2 font-medium text-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
              }`}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
