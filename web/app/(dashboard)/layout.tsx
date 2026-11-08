import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { DoorClosed } from 'lucide-react'
import { ThemeToggle } from '@/components/theme-toggle'
import { NavLinks } from '@/components/nav-links'
import { MobileNav } from '@/components/mobile-nav'
import { LogoutButton } from '@/components/logout-button'
import { parseTheme, THEME_COOKIE } from '@/lib/theme'
import { getUser } from '@/lib/supabase/server'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Defesa em profundidade: o proxy.ts já redireciona, mas validamos aqui também.
  const user = await getUser()
  if (!user) redirect('/login')
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value)

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-50 border-b border-line bg-page md:bg-page/85 md:backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-1 px-4">
          <div className="flex items-center gap-2 font-semibold">
            <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-white">
              <DoorClosed className="size-4" aria-hidden />
            </span>
            <span className="font-heading">Porta Inteligente</span>
          </div>

          <NavLinks />

          <div className="hidden items-center gap-2 md:flex">
            <ThemeToggle initial={theme} />
            <LogoutButton title={user.email ?? undefined} />
          </div>

          <MobileNav theme={theme} email={user.email ?? undefined} />
        </div>
      </header>
      <main className="mx-auto max-w-[1200px] px-4 py-6">{children}</main>
    </div>
  )
}
