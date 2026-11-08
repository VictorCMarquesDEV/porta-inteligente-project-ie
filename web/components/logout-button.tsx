import { LogOut } from 'lucide-react'
import { logout } from '@/app/actions/auth'

/** Botão "Sair": texto vermelho com fundo vermelho claro. */
export function LogoutButton({
  className = '',
  buttonClassName = 'py-1.5',
  title,
}: {
  className?: string
  /** Altura/padding do botão (o menu mobile usa h-12 como os outros itens) */
  buttonClassName?: string
  title?: string
}) {
  return (
    <form action={logout} className={className}>
      <button
        type="submit"
        title={title}
        className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-critical/10 px-3 text-sm font-medium text-critical transition hover:bg-critical/20 ${buttonClassName}`}
      >
        <LogOut className="size-4" aria-hidden />
        Sair
      </button>
    </form>
  )
}
