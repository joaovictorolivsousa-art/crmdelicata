import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type MouseEvent, type TouchEvent } from 'react'
import { Link } from 'react-router-dom'
import { Chip, Field, Modal, useToast } from '../components/ui'
import { useBlocks, useMonthDots, useProfessionals, useRefresh, useWeekAppointments } from '../lib/hooks'
import { deleteRow, insertRow, saveRow, updateRow } from '../lib/db'
import { errMsg } from '../lib/errors'
import { addDays, hhmm, todayStr, TZ, waLink } from '../lib/format'
import { brl } from '../lib/finance'
import { APPT_NEXT, APPT_STATUS, APPT_TONE, labelOf, type Appointment } from '../lib/types'
import { ddmm, dowLabel, fromMin, lanes, mondayOf, nowMin, toMin, type AgendaBlock, type Ev } from '../lib/agenda'
import AppointmentForm, { type ApptPreset } from './AppointmentForm'

type Item = { kind: 'appt'; a: Appointment } | { kind: 'block'; b: AgendaBlock }
type Sheet = { type: 'slot'; date: string; min: number } | { type: 'appt'; a: Appointment } | { type: 'block'; b: AgendaBlock | null; date: string; min: number } | null

function useMedia(q: string) {
  const [m, setM] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const h = () => setM(mq.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [q])
  return m
}

export default function Agenda() {
  const today = todayStr()
  const mobile = useMedia('(max-width: 860px)')
  const toast = useToast()
  const refresh = useRefresh()
  const [day, setDay] = useState(today)
  const [profId, setProfId] = useState<string>('')
  const [showOff, setShowOff] = useState(false)
  const [sheet, setSheet] = useState<Sheet>(null)
  const [form, setForm] = useState<Appointment | 'new' | null>(null)
  const [preset, setPreset] = useState<ApptPreset>({})
  const [now, setNow] = useState(nowMin())
  const dir = useRef(1)
  const scroller = useRef<HTMLDivElement>(null)
  const touchX = useRef<number | null>(null)

  const profs = (useProfessionals().data ?? []).filter((p) => p.ativo)
  const monday = mondayOf(day, addDays)
  const weekEnd = addDays(monday, 6)
  const appts = useWeekAppointments(monday, weekEnd)
  const blocks = useBlocks(monday, weekEnd)
  const hasUnassigned = (appts.data ?? []).some((a) => !a.professional_id)

  useEffect(() => { if (!profId && profs.length) setProfId(profs[0].id) }, [profs, profId])
  useEffect(() => { const t = setInterval(() => setNow(nowMin()), 60000); return () => clearInterval(t) }, [])

  const go = (d: string) => { dir.current = d >= day ? 1 : -1; setDay(d) }
  const step = (n: number) => go(addDays(day, mobile ? n : n * 7))
  const days = mobile ? [day] : Array.from({ length: 6 }, (_, i) => addDays(monday, i))
  const cur = profs.find((p) => p.id === profId)

  const mine = (pid: string | null) => (profId === 'sem' ? !pid : pid === profId)
  const items = useMemo(() => {
    const out: Record<string, Ev<Item>[]> = {}
    for (const a of appts.data ?? []) {
      if (!mine(a.professional_id) || (a.status === 'remarcado' && !showOff)) continue
      const s = toMin(a.hora)
      ;(out[a.data] ??= []).push({ start: s, end: s + a.duracao_min, item: { kind: 'appt', a } })
    }
    if (profId !== 'sem') for (const b of blocks.data ?? []) {
      if (b.professional_id !== profId) continue
      const s = toMin(b.hora)
      ;(out[b.data] ??= []).push({ start: s, end: s + b.duracao_min, item: { kind: 'block', b } })
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appts.data, blocks.data, profId, showOff])

  const all = Object.values(items).flat()
  const rs = Math.min(7 * 60, ...all.map((e) => Math.floor(e.start / 60) * 60))
  const re = Math.max(19 * 60, ...all.map((e) => Math.ceil(e.end / 60) * 60))
  const rows = (re - rs) / 30
  const total = re - rs

  const countFor = (pid: string | null) => (appts.data ?? []).filter((a) => a.status !== 'remarcado' && (a.professional_id ?? null) === pid).length

  function clickCol(e: MouseEvent<HTMLDivElement>, date: string) {
    if (e.target !== e.currentTarget || !profId) return
    const r = e.currentTarget.getBoundingClientRect()
    const min = rs + Math.floor(((e.clientY - r.top) / r.height) * rows) * 30
    setSheet({ type: 'slot', date, min })
  }
  const openNew = (date: string, min?: number) => {
    setPreset({ data: date, hora: min != null ? fromMin(min) : undefined, professional_id: profId && profId !== 'sem' ? profId : undefined })
    setSheet(null)
    setForm('new')
  }
  const openEdit = (a: Appointment) => { setPreset({ data: a.data }); setSheet(null); setForm(a) }

  async function advance(a: Appointment) {
    const next = APPT_NEXT[a.status]
    if (!next) return
    try { await updateRow('appointments', a.id, { status: next.to }); refresh('appointments', 'patients'); setSheet(null) }
    catch (e) { toast(errMsg(e)) }
  }

  const loading = appts.isLoading || blocks.isLoading
  const weekAppts = (appts.data ?? []).filter((a) => a.status !== 'remarcado' && mine(a.professional_id))
  const stats = { sem: weekAppts.length, conf: weekAppts.filter((a) => a.status === 'confirmado').length, hoje: weekAppts.filter((a) => a.data === today).length }
  const name = cur?.nome ?? (profId === 'sem' ? 'Sem doutora' : '')
  const initial = name.replace(/^Dra?\.\s*/, '').charAt(0)

  // Ao carregar/trocar de semana, rola suavemente até o primeiro compromisso (ou a hora atual).
  useEffect(() => {
    const el = scroller.current
    if (loading || !el) return
    const vis = days.flatMap((d) => (items[d] ?? []).map((e) => e.start))
    const target = vis.length ? Math.min(...vis) : days.includes(today) ? now : rs + 60
    el.scrollTo({ top: Math.max(0, ((target - rs) / total) * el.scrollHeight - 70), behavior: 'smooth' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, profId, monday, mobile ? day : ''])

  const swipe = { // deslizar no celular troca o dia
    onTouchStart: (e: TouchEvent) => { touchX.current = mobile ? e.touches[0].clientX : null },
    onTouchEnd: (e: TouchEvent) => {
      if (touchX.current == null) return
      const dx = e.changedTouches[0].clientX - touchX.current
      touchX.current = null
      if (Math.abs(dx) > 70) step(dx < 0 ? 1 : -1)
    },
  }
  return (
    <>
      <header className="aghead">
        <div className="who">
          <span className="av" aria-hidden="true">{initial}</span>
          <div>
            <small>Agenda · {ddmm(monday)} a {ddmm(weekEnd)}/{weekEnd.slice(0, 4)}</small>
            <h1>{name}</h1>
            <p>{cur?.especialidade ?? (profId === 'sem' ? 'Definir doutora na consulta' : '')}</p>
          </div>
        </div>
        <div className="kpis" aria-label="Resumo da semana">
          <div><b key={`s${stats.sem}`}>{stats.sem}</b><span>na semana</span></div>
          <div><b key={`c${stats.conf}`}>{stats.conf}</b><span>confirmadas</span></div>
          <div><b key={`h${stats.hoje}`}>{stats.hoje}</b><span>hoje</span></div>
        </div>
        <div className="agacts">
          <div className="seg">
            <button aria-label={mobile ? 'Dia anterior' : 'Semana anterior'} onClick={() => step(-1)}>‹</button>
            <button onClick={() => go(today)}>Hoje</button>
            <button aria-label={mobile ? 'Próximo dia' : 'Próxima semana'} onClick={() => step(1)}>›</button>
          </div>
          <button className="btn btn-primary" onClick={() => openNew(mobile ? day : today >= monday && today <= weekEnd ? today : monday)}>Novo agendamento</button>
        </div>
      </header>

      <div className="agw">
        <div className="agmain">
          <div className="profchips only-m" role="group" aria-label="Doutora">
            {profs.map((p) => <button key={p.id} className="fchip" aria-pressed={profId === p.id} onClick={() => setProfId(p.id)}>{p.nome.replace('Dra. ', '')}</button>)}
            {hasUnassigned && <button className="fchip" aria-pressed={profId === 'sem'} onClick={() => setProfId('sem')}>Sem doutora</button>}
          </div>
          <div className="daytabs only-m" role="group" aria-label="Dias da semana">
            {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((d) => (
              <button key={d} className={`dtab${d === today ? ' today' : ''}`} aria-pressed={d === day} onClick={() => go(d)}>
                <small>{dowLabel(d)}</small><b>{d.slice(8, 10)}</b>
              </button>
            ))}
          </div>

          {!loading && all.length === 0 && <p className="agempty">Semana livre para {name || 'esta doutora'}. Toque em um horário para agendar.</p>}
          {loading ? <div className="gscroll skel" aria-busy="true" /> : (
            <div className="gscroll" ref={scroller} {...swipe}>
              <div className="grid" key={`${profId}-${monday}-${mobile ? day : ''}`} style={{ '--cols': days.length, '--rows': rows, '--dx': dir.current } as CSSProperties}>
                <div className="gh corner">30 min.</div>
                {days.map((d) => (
                  <div key={d} className={`gh${d === today ? ' today' : ''}`}>{dowLabel(d)} - {ddmm(d)}<small>{d.slice(0, 4)}</small></div>
                ))}
                <div className="gtime">
                  {Array.from({ length: rows }, (_, i) => {
                    const m = rs + i * 30
                    return <div className="tl" key={m}>{m % 60 === 0 ? <><b>{m / 60}</b><span>:00</span></> : <span>:30</span>}</div>
                  })}
                </div>
                {days.map((d) => {
                  const placed = lanes(items[d] ?? [])
                  const showNow = d === today && now >= rs && now <= re
                  return (
                    <div key={d} className={`gcol${d === today ? ' today' : ''}`} onClick={(e) => clickCol(e, d)} role="presentation">
                      {placed.map(({ ev, lane, lanes: n }, idx) => {
                        const style = {
                          top: `${((ev.start - rs) / total) * 100}%`, height: `calc(${((ev.end - ev.start) / total) * 100}% - 2px)`,
                          left: `calc(${(lane / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)`, '--i': idx,
                        } as CSSProperties
                        if (ev.item.kind === 'block') {
                          const b = ev.item.b
                          return <button key={b.id} className="ev block" style={style} onClick={() => setSheet({ type: 'block', b, date: b.data, min: toMin(b.hora) })}># {b.motivo}</button>
                        }
                        const a = ev.item.a
                        const who = a.patient ?? a.lead
                        const aval = /avalia/i.test(a.procedimento ?? '')
                        return (
                          <button key={a.id} className={`ev s-${a.status}${aval ? ' aval' : ''}${a.status === 'remarcado' ? ' off' : ''}`} style={style} onClick={() => setSheet({ type: 'appt', a })}>
                            <b>{(a.status === 'confirmado' || a.status === 'concluido') && <i className="ck">✔</i>}{who?.nome ?? '—'}{a.lead && !a.patient ? ' (lead)' : ''}</b>
                            <span>{hhmm(a.hora)} · {a.procedimento ? `${a.procedimento} · ` : ''}{labelOf(APPT_STATUS, a.status)}</span>
                            {a.agendou && <span className="by">Agendou: {a.agendou.nome.split(' ')[0]}</span>}
                          </button>
                        )
                      })}
                      {showNow && <div className="nowline" style={{ top: `${((now - rs) / total) * 100}%` }} aria-hidden="true" />}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        <aside className="agside">
          <MiniCal day={day} today={today} profId={profId} onPick={go} />
          <label className="agchk"><input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} /> Exibir consulta remarcada</label>
          <div className="plist">
            <h3>Profissional</h3>
            {profs.map((p) => (
              <button key={p.id} className="pitem" aria-pressed={profId === p.id} onClick={() => setProfId(p.id)}>
                <i className="av sm" aria-hidden="true">{p.nome.replace(/^Dra?\.\s*/, '').charAt(0)}</i><span><b>{p.nome}</b><small>{p.especialidade}</small></span><em>{countFor(p.id)}</em>
              </button>
            ))}
            {hasUnassigned && <button className="pitem" aria-pressed={profId === 'sem'} onClick={() => setProfId('sem')}><i className="av sm" aria-hidden="true">?</i><span><b>Sem doutora</b><small>Definir na consulta</small></span><em>{countFor(null)}</em></button>}
          </div>
        </aside>
      </div>

      <button className="fab only-m" aria-label="Novo agendamento" onClick={() => openNew(day)}>+</button>

      {sheet?.type === 'slot' && (
        <Modal title={`${dowLabel(sheet.date)}, ${ddmm(sheet.date)} às ${fromMin(sheet.min)}`} onClose={() => setSheet(null)}>
          <p className="muted" style={{ marginTop: 0 }}>{cur ? cur.nome : 'Sem doutora'}</p>
          <div className="rowx">
            <button className="btn btn-primary" onClick={() => openNew(sheet.date, sheet.min)}>Nova consulta</button>
            {profId !== 'sem' && <button className="btn" onClick={() => setSheet({ type: 'block', b: null, date: sheet.date, min: sheet.min })}>Bloquear horário</button>}
          </div>
        </Modal>
      )}
      {sheet?.type === 'appt' && <ApptSheet a={sheet.a} onClose={() => setSheet(null)} onEdit={() => openEdit(sheet.a)} onAdvance={() => advance(sheet.a)} />}
      {sheet?.type === 'block' && <BlockForm block={sheet.b} profId={profId} date={sheet.date} min={sheet.min} onClose={() => setSheet(null)} />}
      {form && <AppointmentForm appt={form === 'new' ? null : form} preset={preset} onClose={() => setForm(null)} />}
    </>
  )
}

function ApptSheet({ a, onClose, onEdit, onAdvance }: { a: Appointment; onClose: () => void; onEdit: () => void; onAdvance: () => void }) {
  const who = a.patient ?? a.lead
  const next = APPT_NEXT[a.status]
  const wa = waLink(who?.telefone)
  return (
    <Modal title={who?.nome ?? 'Consulta'} onClose={onClose}>
      <p style={{ marginTop: 0 }}>
        <b>{hhmm(a.hora)}</b> · {a.duracao_min} min · {dowLabel(a.data)}, {ddmm(a.data)}<br />
        {a.procedimento && <>{a.procedimento}<br /></>}
        <span className="muted">{a.professional ? a.professional.nome : 'Sem doutora'}</span>
      </p>
      <p className="muted" style={{ fontSize: 13 }}>
        {a.categoria && <>{a.categoria} · </>}{a.valor != null && Number(a.valor) > 0 && <>{brl(Number(a.valor))} · </>}{a.tabela} · {a.atendimento}<br />
        <b>Agendou:</b> {a.agendou?.nome ?? '—'} em {new Date(a.created_at).toLocaleString('pt-BR', { timeZone: TZ })}
      </p>
      {a.observacoes && <p style={{ fontSize: 13 }}><b>Obs.:</b> {a.observacoes}</p>}
      <p><Chip tone={APPT_TONE[a.status]}>{labelOf(APPT_STATUS, a.status)}</Chip></p>
      <div className="rowx">
        {next && <button className="btn btn-primary" onClick={onAdvance}>{next.label}</button>}
        <button className="btn" onClick={onEdit}>Editar</button>
        {a.patient && <Link className="btn" to={`/pacientes/${a.patient.id}`}>Prontuário</Link>}
        {wa && <a className="btn" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
      </div>
    </Modal>
  )
}

function BlockForm({ block, profId, date, min, onClose }: { block: AgendaBlock | null; profId: string; date: string; min: number; onClose: () => void }) {
  const toast = useToast()
  const refresh = useRefresh()
  const [motivo, setMotivo] = useState(block?.motivo ?? '')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true)
    try {
      await saveRow('agenda_blocks', block?.id, {
        professional_id: block?.professional_id ?? profId, data: String(f.get('data')), hora: String(f.get('hora')),
        duracao_min: Number(f.get('duracao_min')), motivo: motivo.trim(),
      })
      refresh('blocks'); onClose()
    } catch (err) { toast(errMsg(err)); setBusy(false) }
  }
  async function remove() {
    if (!block) return
    try { await deleteRow('agenda_blocks', block.id); refresh('blocks'); onClose() } catch (err) { toast(errMsg(err)) }
  }
  return (
    <Modal title={block ? 'Horário bloqueado' : 'Bloquear horário'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="rowx" style={{ marginBottom: 8 }}>
          {['Almoço', 'Fechado', 'Reunião', 'Folga'].map((m) => <button type="button" key={m} className="fchip" aria-pressed={motivo === m} onClick={() => setMotivo(m)}>{m}</button>)}
        </div>
        <div className="fields">
          <Field label="Motivo" full><input className="in" required value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
          <Field label="Data"><input className="in" name="data" type="date" required defaultValue={block?.data ?? date} /></Field>
          <Field label="Início"><input className="in" name="hora" type="time" step={900} required defaultValue={block ? hhmm(block.hora) : fromMin(min)} /></Field>
          <Field label="Duração">
            <select className="in" name="duracao_min" defaultValue={block?.duracao_min ?? 60}>
              {[30, 60, 90, 120, 180, 240, 360, 480, 600, 720].map((d) => <option key={d} value={d}>{d >= 60 ? `${d / 60}h${d % 60 ? '30' : ''}` : `${d} min`}</option>)}
              {block && ![30, 60, 90, 120, 180, 240, 360, 480, 600, 720].includes(block.duracao_min) && <option value={block.duracao_min}>{block.duracao_min} min</option>}
            </select>
          </Field>
        </div>
        <div className="foot">
          <div className="left">{block && <button type="button" className="btn btn-danger" onClick={remove}>Excluir</button>}</div>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={busy || !motivo.trim()}>Salvar</button>
        </div>
      </form>
    </Modal>
  )
}

function MiniCal({ day, today, profId, onPick }: { day: string; today: string; profId: string; onPick: (d: string) => void }) {
  const [m, setM] = useState(day.slice(0, 7))
  useEffect(() => setM(day.slice(0, 7)), [day])
  const first = `${m}-01`
  const start = mondayOf(first, addDays)
  const wk = mondayOf(day, addDays)
  const dots = useMonthDots(start, addDays(start, 41)).data ?? []
  const busy = new Map<string, number>()
  for (const a of dots) if (a.status !== 'remarcado' && (profId === 'sem' ? !a.professional_id : a.professional_id === profId)) busy.set(a.data, (busy.get(a.data) ?? 0) + 1)
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => { // setas = dia/semana · PageUp/PageDown = mês
    const mv: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (e.key in mv) { e.preventDefault(); onPick(addDays(day, mv[e.key])) }
    else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); shift(e.key === 'PageUp' ? -1 : 1) }
  }
  const shift = (n: number) => { const d = new Date(`${m}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); setM(d.toISOString().slice(0, 7)) }
  const label = new Date(`${first}T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  return (
    <div className="mcal">
      <div className="mh"><b>{label}</b><span><button className="btn btn-sm" aria-label="Mês anterior" onClick={() => shift(-1)}>‹</button><button className="btn btn-sm" aria-label="Próximo mês" onClick={() => shift(1)}>›</button></span></div>
      <div className="mg" onKeyDown={onKey}>
        {['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((d) => <small key={d}>{d}</small>)}
        {Array.from({ length: 42 }, (_, i) => addDays(start, i)).map((d) => (
          <button key={d} className={`${d.slice(0, 7) !== m ? 'out ' : ''}${d === today ? 'today ' : ''}${mondayOf(d, addDays) === wk ? 'inwk ' : ''}${d === day ? 'sel' : ''}`} onClick={() => onPick(d)} aria-label={`${Number(d.slice(8, 10))}${busy.get(d) ? `, ${busy.get(d)} consultas` : ''}`}>{Number(d.slice(8, 10))}{busy.has(d) && <i className="dot" />}</button>
        ))}
      </div>
    </div>
  )
}
