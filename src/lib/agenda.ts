export interface AgendaBlock { id: string; professional_id: string; data: string; hora: string; duracao_min: number; motivo: string }

export const DOW = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const dow = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay()
export const dowLabel = (d: string) => DOW[dow(d)]
export const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
export const mondayOf = (d: string, add: (s: string, n: number) => string) => add(d, -((dow(d) + 6) % 7))
export const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
export const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const nowMin = () => {
  const t = new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })
  return toMin(t)
}

export interface Ev<T> { start: number; end: number; item: T }
/** Distribui eventos sobrepostos em "faixas" lado a lado. */
export function lanes<T>(items: Ev<T>[]) {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end)
  const out: { ev: Ev<T>; lane: number; lanes: number }[] = []
  let cluster: { ev: Ev<T>; lane: number }[] = []
  let laneEnds: number[] = []
  let clusterEnd = -1
  const flush = () => { cluster.forEach((c) => out.push({ ...c, lanes: laneEnds.length })); cluster = []; laneEnds = [] }
  for (const ev of sorted) {
    if (cluster.length && ev.start >= clusterEnd) { flush(); clusterEnd = -1 }
    let l = laneEnds.findIndex((e) => e <= ev.start)
    if (l < 0) { l = laneEnds.length; laneEnds.push(ev.end) } else laneEnds[l] = ev.end
    cluster.push({ ev, lane: l })
    clusterEnd = Math.max(clusterEnd, ev.end)
  }
  flush()
  return out
}
