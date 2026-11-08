import type { Metadata } from 'next'
import { DoorClosed } from 'lucide-react'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Entrar · Porta Inteligente' }

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <span className="flex size-12 items-center justify-center rounded-xl bg-accent text-white">
            <DoorClosed className="size-6" aria-hidden />
          </span>
          <div>
            <h1 className="text-xl font-semibold">Porta Inteligente</h1>
            <p className="mt-1 text-sm text-ink-2">Entre para acessar o painel</p>
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
          <LoginForm />
        </div>
      </div>
    </main>
  )
}
