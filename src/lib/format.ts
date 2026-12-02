export const TZ = 'America/Sao_Paulo'

/** Data de hoje (YYYY-MM-DD) no fuso de São Paulo. */
export const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ })

const toUtc = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

export const addDays = (s: string, n: number) => {
  const dt = toUtc(s)
  dt.setUTCDate(dt.getUTCDate() + n)
  return dt.toISOString().slice(0, 10)
}

export const fmtDate = (s: string | null | undefined) => {
  if (!s) return ''
  const [y, m, d] = s.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

export const longDate = (s: string) =>
  toUtc(s).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })

export const weekdayShort = (s: string) =>
  toUtc(s).toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' }).replace('.', '')

export const monthShort = (s: string) =>
  toUtc(s).toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }).replace('.', '')

export const dayNum = (s: string) => Number(s.slice(8, 10))

export const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : '')

export const initials = (name: string) => {
  const w = name.trim().split(/\s+/)
  return ((w[0]?.[0] ?? '?') + (w.length > 1 ? (w[w.length - 1][0] ?? '') : '')).toUpperCase()
}

export const waLink = (tel: string | null | undefined) => {
  const d = (tel ?? '').replace(/\D/g, '')
  if (d.length < 10) return ''
  return `https://wa.me/${d.length <= 11 ? '55' + d : d}`
}

export const pct = (v: number | null | undefined) => (v == null ? '—' : `${v}%`)

export const whenDays = (d: number) => (d === 0 ? 'hoje' : d === 1 ? 'amanhã' : `em ${d} dias`)

/** Remove caracteres que quebram filtros de busca do PostgREST. */
export const cleanSearch = (s: string) => s.replace(/[,()%*\\]/g, ' ').trim()
