import { Link } from 'react-router-dom'
import { useState, type FormEvent } from 'react'
import { useMe } from '../auth/AuthProvider'
import { Avatar, Chip, Empty, Field, Loading, Modal, PageHeader, useToast } from '../components/ui'
import { isManager } from '../lib/permissions'
import { useDebounced, usePatients, useRefresh } from '../lib/hooks'
import { deleteRow, saveRow } from '../lib/db'
import { errMsg } from '../lib/errors'
import { fmtDate, waLink } from '../lib/format'
import { PATIENT_STATUS, PATIENT_TONE, labelOf, type Patient, type PatientStatus } from '../lib/types'
import AppointmentForm from './AppointmentForm'

export default function Patients() {
  const me = useMe()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'todos' | PatientStatus>('todos')
  const search = useDebounced(q)
  const { data, isLoading, isFetching } = usePatients(search, status)
  const [editing, setEditing] = useState<Patient | 'new' | null>(null)
  const [scheduling, setScheduling] = useState<Patient | null>(null)
  const list = data ?? []

  return (
    <>
      <PageHeader title="Pacientes" sub="Cadastro e relacionamento.">
        <button className="btn btn-primary" onClick={() => setEditing('new')}>Novo paciente</button>
      </PageHeader>
      <div className="tools">
        <label className="sr-only" htmlFor="q-pac" style={{ display: 'none' }}>Buscar paciente</label>
        <input
          id="q-pac"
          className="in"
          type="search"
          placeholder="Buscar por nome ou telefone"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoComplete="off"
        />
        {[{ id: 'todos', label: 'Todos' }, ...PATIENT_STATUS].map((s) => (
          <button key={s.id} className="fchip" aria-pressed={status === s.id} onClick={() => setStatus(s.id as 'todos' | PatientStatus)}>
            {s.label}
          </button>
        ))}
      </div>
      <section className="card" aria-busy={isFetching}>
        {isLoading ? (
          <Loading />
        ) : list.length === 0 ? (
          <Empty title={search || status !== 'todos' ? 'Nenhum paciente encontrado' : 'Nenhum paciente cadastrado'}>
            {search || status !== 'todos' ? 'Ajuste a busca ou o filtro.' : 'Use “Novo paciente” para começar.'}
          </Empty>
        ) : (
          list.map((p) => {
            const wa = waLink(p.telefone)
            return (
              <div className="li row-click" key={p.id} onClick={() => setEditing(p)}>
                <Avatar name={p.nome} />
                <div className="main">
                  <strong>{p.nome}</strong>
                  <span>
                    {p.tratamento || 'Sem tratamento registrado'}
                    {p.ultima_visita ? ` · última visita ${fmtDate(p.ultima_visita)}` : ''}
                  </span>
                </div>
                <Chip tone={PATIENT_TONE[p.status]}>{labelOf(PATIENT_STATUS, p.status)}</Chip>
                <Link className="btn btn-sm" to={`/pacientes/${p.id}`} onClick={(e) => e.stopPropagation()}>
                  Prontuário
                </Link>
                <button
                  className="btn btn-sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    setScheduling(p)
                  }}
                >
                  Agendar
                </button>
                {wa && (
                  <a className="btn btn-sm" href={wa} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
                    WhatsApp
                  </a>
                )}
              </div>
            )
          })
        )}
        {list.length >= 300 && <p className="muted" style={{ paddingTop: 10, fontSize: 13 }}>Mostrando os 300 primeiros. Use a busca para refinar.</p>}
      </section>

      {editing && (
        <PatientForm
          patient={editing === 'new' ? null : editing}
          canDelete={isManager(me.role)}
          onClose={() => setEditing(null)}
        />
      )}
      {scheduling && (
        <AppointmentForm
          appt={null}
          preset={{ patient_id: scheduling.id, patientName: scheduling.nome }}
          onClose={() => setScheduling(null)}
        />
      )}
    </>
  )
}

function PatientForm({ patient, canDelete, onClose }: { patient: Patient | null; canDelete: boolean; onClose: () => void }) {
  const toast = useToast()
  const refresh = useRefresh()
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const g = (k: string) => String(f.get(k) ?? '').trim()
    setBusy(true)
    try {
      await saveRow('patients', patient?.id, {
        nome: g('nome'),
        telefone: g('telefone') || null,
        email: g('email') || null,
        nascimento: g('nascimento') || null,
        tratamento: g('tratamento') || null,
        status: g('status'),
        ultima_visita: g('ultima_visita') || null,
        observacoes: g('observacoes') || null,
      })
      refresh('patients')
      onClose()
    } catch (err) {
      toast(errMsg(err))
      setBusy(false)
    }
  }

  async function remove() {
    if (!patient) return
    setBusy(true)
    try {
      await deleteRow('patients', patient.id)
      refresh('patients')
      onClose()
    } catch (err) {
      toast(errMsg(err))
      setBusy(false)
    }
  }

  return (
    <Modal title={patient ? patient.nome : 'Novo paciente'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="fields">
          <Field label="Nome completo" full>
            <input className="in" name="nome" required defaultValue={patient?.nome} />
          </Field>
          <Field label="Telefone / WhatsApp">
            <input className="in" name="telefone" type="tel" defaultValue={patient?.telefone ?? ''} />
          </Field>
          <Field label="E-mail">
            <input className="in" name="email" type="email" defaultValue={patient?.email ?? ''} />
          </Field>
          <Field label="Nascimento">
            <input className="in" name="nascimento" type="date" defaultValue={patient?.nascimento ?? ''} />
          </Field>
          <Field label="Última visita">
            <input className="in" name="ultima_visita" type="date" defaultValue={patient?.ultima_visita ?? ''} />
          </Field>
          <Field label="Tratamento / interesse" full>
            <input className="in" name="tratamento" defaultValue={patient?.tratamento ?? ''} />
          </Field>
          <Field label="Situação">
            <select className="in" name="status" defaultValue={patient?.status ?? 'ativo'}>
              {PATIENT_STATUS.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Observações" full>
            <textarea className="in" name="observacoes" defaultValue={patient?.observacoes ?? ''} />
          </Field>
        </div>
        <div className="foot">
          <div className="left">
            {patient && canDelete && (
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
