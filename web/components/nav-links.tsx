'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const links = [
  { href: '/', label: 'Painel' },
  { href: '/configuracoes', label: 'Configurações' },
]

export function NavLinks() {
  const pathname = usePathname()
  return (
    <nav className="flex min-w-0 items-center gap-0.5 md:gap-1">
      {links.map((l) => {
        const active = l.href === '/' ? pathname === '/' : pathname.startsWith(l.href)
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? 'page' : undefined}
            className={`rounded-lg px-2 py-1.5 text-sm whitespace-nowrap transition md:px-3 ${
              active ? 'bg-surface-2 font-medium text-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
            }`}
          >
            {l.label}
          </Link>
        )
      })}
    </nav>
  )
}
