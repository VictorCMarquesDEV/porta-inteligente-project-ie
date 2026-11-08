import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'

/**
 * Regras de navegação:
 *   - Deslogado  → qualquer página redireciona para /login.
 *   - Logado     → /login redireciona para / (home). Nunca vê o login.
 *   - /api/device/* fica FORA (a ESP32 autentica por token, não por sessão).
 *
 * Também renova o cookie de sessão do Supabase a cada navegação.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  // Não coloque código entre createServerClient e getUser (recomendação do @supabase/ssr).
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl
  const isLoginPage = pathname === '/login' || pathname.startsWith('/login/')

  if (!user && !isLoginPage) return redirectTo('/login', request, response)
  if (user && isLoginPage) return redirectTo('/', request, response)

  return response
}

/** Redireciona preservando cookies de sessão que o Supabase possa ter renovado. */
function redirectTo(path: string, request: NextRequest, from: NextResponse) {
  const url = request.nextUrl.clone()
  url.pathname = path
  url.search = ''
  const redirect = NextResponse.redirect(url)
  from.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
  return redirect
}

export const config = {
  matcher: [
    // Tudo, exceto: rotas da placa, arquivos estáticos e imagens.
    '/((?!api/device|_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
}
