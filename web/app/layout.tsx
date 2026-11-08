import type { Metadata, Viewport } from 'next'
import { Space_Grotesk } from 'next/font/google'
import { cookies } from 'next/headers'
import { parseTheme, THEME_COOKIE, themeAttr } from '@/lib/theme'
import './globals.css'

const fontHeading = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-space-grotesk',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Porta Inteligente',
  description: 'Contador de pessoas e sistema de segurança para porta (ESP32 + Supabase)',
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f9f9f7' },
    { media: '(prefers-color-scheme: dark)', color: '#0d0d0d' },
  ],
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value)

  return (
    <html lang="pt-BR" data-theme={themeAttr(theme)} className={fontHeading.variable}>
      <body className="min-h-dvh">{children}</body>
    </html>
  )
}
