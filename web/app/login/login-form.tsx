'use client'

import { useActionState } from 'react'
import { Loader2 } from 'lucide-react'
import { login, type LoginState } from '@/app/actions/auth'

const initial: LoginState = {}

export function LoginForm() {
  const [state, formAction, pending] = useActionState(login, initial)

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">E-mail</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          className="h-10 rounded-lg border border-line bg-page px-3 outline-none focus:border-accent focus:ring-2 focus:ring-accent/25"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">Senha</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="h-10 rounded-lg border border-line bg-page px-3 outline-none focus:border-accent focus:ring-2 focus:ring-accent/25"
        />
      </label>

      {state.error && (
        <p role="alert" className="rounded-lg bg-critical/10 px-3 py-2 text-sm text-ink">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="mt-2 flex h-10 items-center justify-center gap-2 rounded-lg bg-accent font-medium text-white transition hover:brightness-110 disabled:opacity-60"
      >
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
        Entrar
      </button>
    </form>
  )
}
