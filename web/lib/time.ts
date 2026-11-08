// Utilitários de fuso horário sem dependências (Intl).

export const DEFAULT_TZ = 'America/Recife'

/** Dispositivo é considerado offline se o último heartbeat for mais antigo que isso. */
export const ONLINE_THRESHOLD_MS = 15_000

/** Partes de data/hora de um instante no fuso informado. */
export function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  }).formatToParts(date)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')),
    minute: Number(get('minute')),
    weekday: weekdays.indexOf(get('weekday')),
    dateKey: `${get('year')}-${get('month')}-${get('day')}`,
  }
}

const pad2 = (n: number) => String(n).padStart(2, '0')

export function formatTime(iso: string | Date, timeZone: string) {
  const p = zonedParts(typeof iso === 'string' ? new Date(iso) : iso, timeZone)
  return `${pad2(p.hour)}h${pad2(p.minute)}`
}

export function formatDateTime(iso: string | Date, timeZone: string) {
  const date = typeof iso === 'string' ? new Date(iso) : iso
  const p = zonedParts(date, timeZone)
  return `${pad2(p.day)}/${pad2(p.month)} ${formatTime(date, timeZone)}`
}

export function plural(n: number, singular: string, pluralForm: string) {
  return `${n.toLocaleString('pt-BR')} ${n === 1 ? singular : pluralForm}`
}

export function formatShortDate(isoDate: string) {
  // isoDate = "YYYY-MM-DD" (dia local já calculado no banco)
  const [, m, d] = isoDate.split('-')
  return `${d}/${m}`
}

export function formatDuration(totalSeconds: number) {
  const s = Math.max(0, Math.round(totalSeconds))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}min`
  if (m > 0) return `${m}min`
  return `${s}s`
}

export const WEEKDAYS_PT = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
export const WEEKDAYS_SHORT_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
