// Tema salvo em cookie: o servidor já renderiza <html data-theme> certo (sem "piscar").
export type Theme = 'system' | 'light' | 'dark'

export const THEME_COOKIE = 'theme'
export const THEME_MAX_AGE = 60 * 60 * 24 * 365 // 1 ano

export function parseTheme(value: string | undefined): Theme {
  return value === 'light' || value === 'dark' ? value : 'system'
}

/** Valor do atributo data-theme no <html> (sem atributo = segue o sistema). */
export function themeAttr(theme: Theme): 'light' | 'dark' | undefined {
  return theme === 'system' ? undefined : theme
}
