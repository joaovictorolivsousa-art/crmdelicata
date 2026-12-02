import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useMe } from '../auth/AuthProvider'
import { Field, Modal, useToast } from '../components/ui'
import { isManager } from '../lib/permissions'
import { useDebounced, useProcedures, useProfessionals, useRefresh } from '../lib/hooks'
import { deleteRow, saveRow } from '../lib/db'
import { supabase } from '../lib/supabase'
import { errMsg } from '../lib/errors'
import { brl } from '../lib/finance'
import { fromMin, toMin } from '../lib/agenda'
import { cleanSearch, hhmm, todayStr, TZ } from '../lib/format'
import { APPT_STATUS, ATENDIMENTOS, TABELAS, type Appointment, type ApptStatus, type PersonRef } from '../lib/types'

export interface ApptPreset {
  data?: string
  patient_id?: string
  patientName?: string
  lead_id?: string
  leadName?: string
  procedimento?: string
  professional_id?: string
  hora?: string
}

const KEEP = '__keep'
const clampMin = (m: number) => Math.min(Math.max(m, 0), 24 * 60 - 1)

/** Cria ou edita um agendamento (e, se preciso, cadastra o paciente na hora). Usado pela agenda, por pacientes e por leads. */
export default function AppointmentForm({
  appt,
  preset,
  onClose,
}: {
  appt: Appointment | null
  preset?: ApptPreset
  onClose: () => void
}) {
  const me = useMe()
  const toast = useToast()
  const refresh = useRefresh()
  const profs = useProfessionals()
  const procsQ = useProcedures()
  const [busy, setBusy] = useState(false)

  // --- Cliente -------------------------------------------------------
  const initialName = appt?.patient?.nome ?? appt?.lead?.nome ?? preset?.patientName ?? preset?.leadName ?? ''
  const [mode, setMode] = useState<'cadastrado' | 'novo'>('cadastrado')
  const [patientId, setPatientId] = useState<string | null>(appt?.patient_id ?? preset?.patient_id ?? null)
  const [leadId] = useState<string | null>(appt?.lead_id ?? preset?.lead_id ?? null)
  const [name, setName] = useState(initialName)
  const [phone, setPhone] = useState(appt?.patient?.telefone ?? appt?.lead?.telefone ?? '')
  const [picked, setPicked] = useState(Boolean(initialName))
  const [hits, setHits] = useState<PersonRef[]>([])
  const debounced = useDebounced(name, 250)
  const locked = Boolean(appt) || (Boolean(leadId) && !patientId) // edição ou avaliação de lead: não troca o cliente

  useEffect(() => {
    if (picked || mode !== 'cadastrado') return
    const s = cleanSearch(debounced)
    if (s.length < 2) { setHits([]); return }
    const digits = s.replace(/\D/g, '')
    let q = supabase.from('patients').select('id,nome,telefone').order('nome').limit(6)
    q = digits.length >= 3 ? q.or(`nome.ilike.*${s}*,telefone_digits.ilike.*${digits}*`) : q.ilike('nome', `%${s}%`)
    let off = false
    q.then(({ data }) => { if (!off) setHits((data ?? []) as PersonRef[]) })
    return () => { off = true }
  }, [debounced, picked, mode])

  // --- Horário -------------------------------------------------------
  const [start, setStart] = useState(hhmm(appt?.hora) || preset?.hora || '09:00')
  const [end, setEnd] = useState(() => fromMin(clampMin(toMin(hhmm(appt?.hora) || preset?.hora || '09:00') + (appt?.duracao_min ?? 30))))
  const changeStart = (v: string) => {
    const d = toMin(end) - toMin(start)
    setStart(v)
    if (v && d > 0) setEnd(fromMin(clampMin(toMin(v) + d)))
  }

  // --- Procedimento --------------------------------------------------
  const keepText = appt?.procedimento ?? preset?.procedimento ?? ''
  const allProcs = procsQ.data ?? []
  const procs = allProcs.filter((p) => p.ativo || p.id === appt?.procedure_id)
  const [procId, setProcId] = useState<string>(appt?.procedure_id ?? (keepText ? KEEP : ''))
  const [categoria, setCategoria] = useState(appt?.categoria ?? '')
  const categorias = useMemo(() => [...new Set(procs.map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [procs])
  const visible = categoria ? procs.filter((p) => p.categoria === categoria) : procs
  const chosen = procs.find((p) => p.id === procId)
  const valorShown = chosen ? Number(chosen.valor) : procId === KEEP ? appt?.valor ?? null : null

  const defaultProf = appt?.professional_id ?? preset?.professional_id ?? ''
  const agendouTxt = appt
    ? `${new Date(appt.created_at).toLocaleString('pt-BR', { timeZone: TZ })}  ${(appt.agendou?.nome ?? '—').toUpperCase()}`
    : `Será registrado em seu nome: ${me.nome.toUpperCase()}`

  /** Garante o paciente: cadastra se for novo. Devolve undefined quando já existe cadastro igual (aborta e avisa). */
  async function ensurePatient(): Promise<string | null | undefined> {
    if (mode !== 'novo' || patientId) return patientId
    const nome = name.trim()
    const tel = phone.trim()
    const digits = tel.replace(/\D/g, '')
    if (digits.length >= 8) {
      const { data: dup } = await supabase.from('patients').select('id,nome,telefone').eq('telefone_digits', digits).limit(1)
      if (dup?.length) {
        setPatientId(dup[0].id); setName(dup[0].nome); setPicked(true); setMode('cadastrado')
        toast(`Já existe um cadastro com este telefone: ${dup[0].nome}. Selecionei esse paciente; confira e salve de novo.`)
        return undefined
      }
    }
    const { data, error } = await supabase.from('patients').insert({ nome, telefone: tel || null }).select('id').single()
    if (error) throw error
    setPatientId(data.id); setPicked(true); setMode('cadastrado')
    refresh('patients')
    return data.id as string
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const g = (k: string) => String(f.get(k) ?? '').trim()
    if (!patientId && !leadId && !(mode === 'novo' && name.trim().length >= 2)) {
      toast(mode === 'novo' ? 'Informe o nome do novo cliente.' : 'Escolha um cliente da lista ou cadastre um novo.')
      return
    }
    const dur = toMin(end) - toMin(start)
    if (!(dur >= 5 && dur <= 480)) { toast('O horário final deve ser depois do inicial (máximo de 8 horas).'); return }
    setBusy(true)
    try {
      const pid = await ensurePatient()
      if (pid === undefined) { setBusy(false); return }
      await saveRow('appointments', appt?.id, {
        patient_id: pid,
        lead_id: leadId,
        professional_id: g('professional_id') || null,
        data: g('data'),
        hora: start,
        duracao_min: dur,
        procedure_id: chosen?.id ?? (procId === KEEP ? appt?.procedure_id ?? null : null),
        procedimento: chosen?.nome ?? (procId === KEEP ? keepText || null : null),
        valor: valorShown,
        categoria: chosen?.categoria ?? (categoria || null),
        tabela: g('tabela') || 'PARTICULAR',
        atendimento: g('atendimento') || 'ATEND. CLINICO',
        status: g('status'),
        observacoes: g('observacoes') || null,
      })
      refresh('appointments', 'leads', 'patients')
      onClose()
    } catch (err) {
      toast(errMsg(err))
      setBusy(false)
    }
  }

  async function remove() {
    if (!appt) return
    setBusy(true)
    try {
      await deleteRow('appointments', appt.id)
      refresh('appointments')
      onClose()
    } catch (err) {
      toast(errMsg(err))
      setBusy(false)
    }
  }

  return (
    <Modal title={appt ? 'Agendamento' : 'Novo agendamento'} onClose={onClose}>
      <form onSubmit={submit} autoComplete="off">
        <div className="fields">
          <Field label="Data">
            <input className="in" name="data" type="date" required defaultValue={appt?.data ?? preset?.data ?? todayStr()} />
          </Field>
          <Field label="Profissional">
            <select className="in" name="professional_id" defaultValue={defaultProf} key={defaultProf}>
              <option value="">Selecione a doutora</option>
              {(profs.data ?? []).filter((p) => p.ativo || p.id === appt?.professional_id).map((p) => (
                <option key={p.id} value={p.id}>{p.nome}{p.especialidade ? ` · ${p.especialidade}` : ''}</option>
              ))}
            </select>
          </Field>
          <Field label="Horário inicial">
            <input className="in" type="time" required value={start} onChange={(e) => changeStart(e.target.value)} />
          </Field>
          <Field label="Horário final">
            <input className="in" type="time" required value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>

          <div className="full rowx" role="radiogroup" aria-label="Tipo de cliente">
            <label className="agchk">
              <input type="radio" name="tipo" checked={mode === 'cadastrado'} disabled={locked}
                onChange={() => { setMode('cadastrado'); setPicked(false); setPatientId(null); setName(''); setPhone('') }} /> Cliente cadastrado
            </label>
            <label className="agchk">
              <input type="radio" name="tipo" checked={mode === 'novo'} disabled={locked}
                onChange={() => { setMode('novo'); setPicked(false); setPatientId(null); setHits([]) }} /> Cliente sem cadastro (cadastrar agora)
            </label>
          </div>

          <div className="full">
            <Field label={mode === 'novo' ? 'Nome do novo cliente' : leadId && !patientId ? 'Lead (avaliação)' : 'Nome do cliente'}>
              <input
                className="in"
                value={name}
                readOnly={locked}
                required
                placeholder={mode === 'novo' ? 'Nome completo' : 'Digite o nome ou telefone para buscar'}
                onChange={(e) => {
                  setName(e.target.value)
                  if (mode === 'cadastrado') { setPicked(false); setPatientId(null); setPhone('') }
                }}
              />
            </Field>
            {mode === 'cadastrado' && !picked && !locked && (
              <div className="picks">
                {hits.map((h) => (
                  <button type="button" key={h.id} onClick={() => { setPatientId(h.id); setName(h.nome); setPhone(h.telefone ?? ''); setPicked(true); setHits([]) }}>
                    <span>{h.nome}</span>
                    <span className="muted">{h.telefone}</span>
                  </button>
                ))}
                {name.trim().length >= 2 && (
                  <button type="button" onClick={() => { setMode('novo'); setHits([]) }}>
                    <span>+ Cadastrar “{name.trim()}” como novo cliente</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <Field label="Telefone">
            <input className="in" inputMode="tel" value={phone} readOnly={mode === 'cadastrado'} placeholder={mode === 'novo' ? '(22) 99999-9999' : ''} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Field label="Situação">
            <select className="in" name="status" defaultValue={appt?.status ?? ('agendado' as ApptStatus)}>
              {APPT_STATUS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </Field>

          <Field label="Observação" full>
            <textarea className="in" name="observacoes" defaultValue={appt?.observacoes ?? ''} />
          </Field>

          <Field label="Categoria" full>
            <select className="in" value={categoria} onChange={(e) => { setCategoria(e.target.value); if (chosen && chosen.categoria !== e.target.value) setProcId('') }}>
              <option value="">&lt; Nenhuma &gt;</option>
              {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Procedimento" full>
            <select className="in" value={procId} onChange={(e) => { setProcId(e.target.value); const p = procs.find((x) => x.id === e.target.value); if (p) setCategoria(p.categoria) }}>
              <option value="">Nenhum / a definir</option>
              {procId === KEEP && keepText && <option value={KEEP}>Atual: {keepText}</option>}
              {visible.map((p) => (
                <option key={p.id} value={p.id}>{p.codigo ? `${p.codigo} · ` : ''}{p.nome} — {Number(p.valor) > 0 ? brl(Number(p.valor)) : 'valor a definir'}</option>
              ))}
            </select>
            {valorShown != null && <small className="muted">Valor do procedimento: {brl(Number(valorShown))}</small>}
          </Field>

          <Field label="Tabela">
            <select className="in" name="tabela" defaultValue={appt?.tabela ?? TABELAS[0]}>
              {TABELAS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Atendimento">
            <select className="in" name="atendimento" defaultValue={appt?.atendimento ?? ATENDIMENTOS[0]}>
              {ATENDIMENTOS.map((t) => <option key={t} value={t}>{t}</option>)}
              {appt && !ATENDIMENTOS.includes(appt.atendimento) && <option value={appt.atendimento}>{appt.atendimento}</option>}
            </select>
          </Field>

          <Field label="Agendou" full>
            <input className="in" readOnly value={agendouTxt} />
          </Field>
        </div>
        <div className="foot">
          <div className="left">
            {appt && isManager(me.role) && (
              <button type="button" className="btn btn-danger" disabled={busy} onClick={remove}>Excluir</button>
            )}
          </div>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>Salvar</button>
        </div>
      </form>
    </Modal>
  )
}
