import { useState, type DragEvent, type FormEvent } from 'react'
import { useMe } from '../auth/AuthProvider'
import { Chip, Empty, Field, Loading, Modal, PageHeader, useToast } from '../components/ui'
import { isManager } from '../lib/permissions'
import { useLeads, useRefresh } from '../lib/hooks'
import { deleteRow, saveRow, updateRow } from '../lib/db'
import { supabase } from '../lib/supabase'
import { errMsg } from '../lib/errors'
import { fmtDate, todayStr, waLink } from '../lib/format'
import { INTERESTS, SOURCES, STAGES, labelOf, type Lead, type LeadStage } from '../lib/types'
import AppointmentForm from './AppointmentForm'

export default function Leads() {
  const me = useMe()
  const toast = useToast()
  const refresh = useRefresh()
  const { data, isLoading } = useLeads()
  const [editing, setEditing] = useState<Lead | 'new' | null>(null)
  const [scheduling, setScheduling] = useState<Lead | null>(null)
  const [over, setOver] = useState<LeadStage | null>(null)
  const t = todayStr()

  async function move(id: string, etapa: LeadStage) {
    const lead = data?.find((l) => l.id === id)
    if (!lead || lead.etapa === etapa) return
    try {
      await updateRow('leads', id, { etapa })
      refresh('leads')
    } catch (e) {
      toast(errMsg(e))
    }
  }

  function onDrop(e: DragEvent, etapa: LeadStage) {
    e.preventDefault()
    setOver(null)
    const id = e.dataTransfer.getData('text/plain')
    if (id) void move(id, etapa)
  }

  const leads = data ?? []

  return (
    <>
      <PageHeader title="Funil de leads" sub="Arraste os cartões entre as etapas ou use as setas.">
        <button className="btn btn-primary" onClick={() => setEditing('new')}>Novo lead</button>
      </PageHeader>

      {isLoading ? (
        <Loading />
      ) : (
        <>
          {leads.length === 0 && (
            <div className="card" style={{ marginBottom: 14 }}>
              <Empty title="Nenhum lead ainda">Cadastre quem entrou em contato para acompanhar até o fechamento.</Empty>
            </div>
          )}
          <div className="board">
            {STAGES.map((s, si) => {
              const items = leads
                .filter((l) => l.etapa === s.id)
                .sort((a, b) => (a.proximo_contato ?? '9').localeCompare(b.proximo_contato ?? '9'))
              return (
                <section
                  key={s.id}
                  className={`col${over === s.id ? ' over' : ''}`}
                  aria-label={s.label}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setOver(s.id)
                  }}
                  onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
                  onDrop={(e) => onDrop(e, s.id)}
                >
                  <h3>
                    <span>{s.label}</span>
                    <span className="num">{items.length}</span>
                  </h3>
                  {items.map((l) => {
                    const late = !!l.proximo_contato && l.proximo_contato <= t && l.etapa !== 'fechado' && l.etapa !== 'perdido'
                    const i = STAGES.findIndex((x) => x.id === l.etapa)
                    const wa = waLink(l.telefone)
                    return (
                      <article
                        key={l.id}
                        className="lead"
                        draggable
                        tabIndex={0}
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', l.id)
                          e.dataTransfer.effectAllowed = 'move'
                        }}
                        onClick={() => setEditing(l)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') setEditing(l)
                        }}
                      >
                        <strong>{l.nome}</strong>
                        <div className="lead-sub">
                          {l.interesse ?? '—'} · {labelOf(SOURCES, l.origem)}
                        </div>
                        {l.proximo_contato && (
                          <div className={`lead-next${late ? ' late' : ''}`}>
                            {late ? 'Contatar desde ' : 'Próximo contato: '}
                            {fmtDate(l.proximo_contato)}
                          </div>
                        )}
                        <div className="lead-btns" onClick={(e) => e.stopPropagation()}>
                          {wa && (
                            <a className="btn btn-sm" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>
                          )}
                          <button
                            className="mini"
                            aria-label="Etapa anterior"
                            disabled={si === 0 || i <= 0}
                            onClick={() => move(l.id, STAGES[i - 1].id)}
                          >
                            ‹
                          </button>
                          <button
                            className="mini"
                            aria-label="Próxima etapa"
                            disabled={i >= STAGES.length - 1}
                            onClick={() => move(l.id, STAGES[i + 1].id)}
                          >
                            ›
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </section>
              )
            })}
          </div>
        </>
      )}

      {editing && (
        <LeadForm
          lead={editing === 'new' ? null : editing}
          canDelete={isManager(me.role)}
          onClose={() => setEditing(null)}
          onSchedule={(l) => {
            setEditing(null)
            setScheduling(l)
          }}
        />
      )}
      {scheduling && (
        <AppointmentForm
          appt={null}
          preset={{ lead_id: scheduling.id, leadName: scheduling.nome, procedimento: 'Avaliação' }}
          onClose={() => setScheduling(null)}
        />
      )}
    </>
  )
}

function LeadForm({
  lead,
  canDelete,
  onClose,
  onSchedule,
}: {
  lead: Lead | null
  canDelete: boolean
  onClose: () => void
  onSchedule: (l: Lead) => void
}) {
  const toast = useToast()
  const refresh = useRefresh()
  const [busy, setBusy] = useState(false)
  const [etapa, setEtapa] = useState<LeadStage>(lead?.etapa ?? 'novo')

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const g = (k: string) => String(f.get(k) ?? '').trim()
    setBusy(true)
    try {
      await saveRow('leads', lead?.id, {
        nome: g('nome'),
        telefone: g('telefone') || null,
        origem: g('origem'),
        interesse: g('interesse') || null,
        etapa,
        proximo_contato: g('proximo_contato') || null,
        motivo_perda: etapa === 'perdido' ? g('motivo_perda') || null : null,
        observacoes: g('observacoes') || null,
      })
      refresh('leads')
      onClose()
    } catch (err) {
      toast(errMsg(err))
      setBusy(false)
    }
  }

  async function toPatient() {
    if (!lead) return
    setBusy(true)
    const { error } = await supabase.rpc('convert_lead_to_patient', { p_lead_id: lead.id })
    if (error) {
      toast(errMsg(error))
      setBusy(false)
      return
    }
    refresh('leads', 'patients')
    toast('Paciente cadastrado a partir do lead.')
    onClose()
  }

  async function remove() {
    if (!lead) return
    setBusy(true)
    try {
      await deleteRow('leads', lead.id)
      refresh('leads')
      onClose()
    } catch (err) {
      toast(errMsg(err))
      setBusy(false)
    }
  }

  return (
    <Modal title={lead ? `Lead: ${lead.nome}` : 'Novo lead'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="fields">
          <Field label="Nome" full>
            <input className="in" name="nome" required defaultValue={lead?.nome} />
          </Field>
          <Field label="Telefone / WhatsApp">
            <input className="in" name="telefone" type="tel" defaultValue={lead?.telefone ?? ''} />
          </Field>
          <Field label="Origem">
            <select className="in" name="origem" defaultValue={lead?.origem ?? 'instagram'}>
              {SOURCES.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Interesse">
            <select className="in" name="interesse" defaultValue={lead?.interesse ?? 'Avaliação'}>
              {INTERESTS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </Field>
          <Field label="Etapa">
            <select className="in" value={etapa} onChange={(e) => setEtapa(e.target.value as LeadStage)}>
              {STAGES.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Próximo contato">
            <input className="in" name="proximo_contato" type="date" defaultValue={lead?.proximo_contato ?? ''} />
          </Field>
          {etapa === 'perdido' && (
            <Field label="Motivo da perda">
              <input className="in" name="motivo_perda" defaultValue={lead?.motivo_perda ?? ''} placeholder="Preço, distância, outra clínica…" />
            </Field>
          )}
          <Field label="Observações" full>
            <textarea className="in" name="observacoes" defaultValue={lead?.observacoes ?? ''} />
          </Field>
        </div>
        <div className="foot">
          <div className="left">
            {lead && (
              <>
                <button type="button" className="btn" onClick={() => onSchedule(lead)}>Agendar avaliação</button>
                {!lead.patient_id && (
                  <button type="button" className="btn" disabled={busy} onClick={toPatient}>Virar paciente</button>
                )}
                {canDelete && (
                  <button type="button" className="btn btn-danger" disabled={busy} onClick={remove}>Excluir</button>
                )}
              </>
            )}
          </div>
          {lead?.patient_id && <Chip tone="ok">Já é paciente</Chip>}
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>Salvar</button>
        </div>
      </form>
    </Modal>
  )
}
