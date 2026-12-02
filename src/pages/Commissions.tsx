import { useMemo, useState, type FormEvent } from 'react'
import { Chip, Empty, Field, Loading, Modal, PageHeader, useToast } from '../components/ui'
import { useCommission, useCommissionRules, useProfiles, useRefresh } from '../lib/hooks'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { errMsg } from '../lib/errors'
import { brl } from '../lib/finance'
import { hhmm, todayStr } from '../lib/format'
import { ddmm } from '../lib/agenda'
import { APPT_STATUS, APPT_TONE, labelOf, roleLabel, type ApptStatus } from '../lib/types'
import type { CommissionRow } from '../lib/commission'

const monthEnd = (ym: string) => { const d = new Date(`${ym}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10) }
const shiftMonth = (ym: string, n: number) => { const d = new Date(`${ym}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7) }
const num = (v: unknown) => Number(v ?? 0)

interface Person { id: string | null; nome: string; rows: CommissionRow[] }

export default function Commissions() {
  const [month, setMonth] = useState(todayStr().slice(0, 7))
  const [open, setOpen] = useState<string | null>(null)
  const [config, setConfig] = useState(false)
  const report = useCommission(`${month}-01`, monthEnd(month))
  const rulesQ = useCommissionRules()
  const profiles = useProfiles()

  const people = useMemo<Person[]>(() => {
    const by = new Map<string, Person>()
    for (const r of report.data ?? []) {
      const key = r.agendou_id ?? 'none'
      const p = by.get(key) ?? { id: r.agendou_id, nome: r.agendou_nome ?? 'Sem registro', rows: [] }
      p.rows.push(r)
      by.set(key, p)
    }
    return [...by.values()].sort((a, b) => sum(b.rows, 'comissao_total') - sum(a.rows, 'comissao_total') || a.nome.localeCompare(b.nome, 'pt-BR'))
  }, [report.data])

  const roleOf = (id: string | null) => (profiles.data ?? []).find((p) => p.id === id)?.role
  const ruleOf = (id: string | null) => rulesQ.data?.rules.find((r) => r.profile_id === id && r.ativo)
  const total = sum(report.data ?? [], 'comissao_total')
  const selected = people.find((p) => (p.id ?? 'none') === open)
  const label = new Date(`${month}-01T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })

  return (
    <>
      <PageHeader title="Comissões" sub="Quem agendou ganha: percentual sobre o valor do procedimento (compareceu) e sobre o orçamento aprovado (compareceu e fechou).">
        <button className="btn" onClick={() => setConfig(true)}>Definir percentuais</button>
      </PageHeader>

      <div className="rowx" style={{ marginBottom: 12 }}>
        <div className="seg">
          <button aria-label="Mês anterior" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <button onClick={() => setMonth(todayStr().slice(0, 7))}>{label}</button>
          <button aria-label="Próximo mês" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        <span className="muted">Comissão total no mês: <b>{brl(total)}</b></span>
      </div>

      {report.isLoading || rulesQ.isLoading ? <section className="card"><Loading /></section> : report.error ? (
        <section className="card"><Empty title="Não foi possível carregar as comissões">Rode o script delicata_comissoes.sql no Supabase e atualize a página.</Empty></section>
      ) : people.length === 0 ? (
        <section className="card"><Empty title="Nenhum agendamento neste mês" /></section>
      ) : (
        <>
          <div className="cgrid">
            {people.map((p) => {
              const rule = ruleOf(p.id)
              const att = p.rows.filter((r) => r.compareceu)
              const closed = att.filter((r) => num(r.valor_fechado) > 0)
              const k = p.id ?? 'none'
              return (
                <button key={k} className="card ccard" aria-pressed={open === k} onClick={() => setOpen(open === k ? null : k)}>
                  <span><b>{p.nome}</b> {roleOf(p.id) && <Chip>{roleLabel(roleOf(p.id)!)}</Chip>}</span>
                  <span className="big">{brl(sum(p.rows, 'comissao_total'))}</span>
                  <small>{p.rows.length} agendados · {att.length} compareceram · {closed.length} fecharam</small>
                  <small>Fechado: {brl(sum(p.rows, 'valor_fechado'))}</small>
                  <small>{rule ? `${rule.pct_compareceu}% comparecimento · ${rule.pct_fechou}% fechamento` : p.id ? 'Sem percentual definido' : 'Agendamento sem autor registrado'}</small>
                </button>
              )
            })}
          </div>

          {selected && (
            <section className="card">
              <h2>Agendamentos de {selected.nome}</h2>
              <div className="cscroll">
                <table className="ctable">
                  <thead>
                    <tr><th>Data</th><th>Paciente</th><th>Procedimento</th><th>Situação</th><th className="num">Valor proc.</th><th className="num">Fechado</th><th className="num">Comissão</th></tr>
                  </thead>
                  <tbody>
                    {selected.rows.map((r) => (
                      <tr key={r.appointment_id}>
                        <td>{ddmm(r.data)} {hhmm(r.hora)}</td>
                        <td>{r.paciente}</td>
                        <td>{r.procedimento ?? '—'}</td>
                        <td><Chip tone={APPT_TONE[r.status as ApptStatus]}>{labelOf(APPT_STATUS, r.status)}</Chip></td>
                        <td className="num">{num(r.valor) ? brl(num(r.valor)) : '—'}</td>
                        <td className="num">{num(r.valor_fechado) ? brl(num(r.valor_fechado)) : '—'}</td>
                        <td className="num"><b>{brl(num(r.comissao_total))}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>
                O orçamento aprovado é creditado à última consulta em que o paciente compareceu, até {rulesQ.data?.janela ?? 30} dias antes da aprovação.
              </p>
            </section>
          )}
        </>
      )}

      {config && <RulesForm onClose={() => setConfig(false)} />}
    </>
  )
}

function sum(rows: CommissionRow[], k: 'comissao_total' | 'valor_fechado') {
  return rows.reduce((t, r) => t + num(r[k]), 0)
}

function RulesForm({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const refresh = useRefresh()
  const profiles = (useProfiles().data ?? []).filter((p) => p.ativo)
  const q = useCommissionRules()
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const n = (k: string) => Math.min(100, Math.max(0, Number(String(f.get(k) ?? '0').replace(',', '.')) || 0))
    const rows = profiles.map((p) => ({ profile_id: p.id, pct_compareceu: n(`c-${p.id}`), pct_fechou: n(`f-${p.id}`), ativo: f.get(`a-${p.id}`) === 'on' }))
    setBusy(true)
    try {
      const r1 = await supabase.from('commission_rules').upsert(rows, { onConflict: 'profile_id' })
      if (r1.error) throw r1.error
      const janela = Math.min(365, Math.max(0, Math.round(Number(f.get('janela')) || 0)))
      const r2 = await supabase.from('commission_settings').update({ janela_dias: janela }).eq('id', true)
      if (r2.error) throw r2.error
      qc.invalidateQueries({ queryKey: ['commission-rules'] })
      refresh('appointments')
      toast('Percentuais salvos.')
      onClose()
    } catch (err) {
      toast(errMsg(err))
      setBusy(false)
    }
  }

  return (
    <Modal title="Percentuais de comissão" onClose={onClose}>
      {q.isLoading ? <Loading /> : (
        <form onSubmit={submit}>
          <p className="muted" style={{ marginTop: 0 }}>
            Defina para cada pessoa o percentual sobre o <b>valor do procedimento</b> quando o paciente comparece e sobre o
            <b> valor do orçamento aprovado</b> quando ele comparece e fecha. Os dois se somam.
          </p>
          <div className="cscroll">
            <table className="ctable">
              <thead><tr><th>Pessoa</th><th>Compareceu (%)</th><th>Compareceu e fechou (%)</th><th>Ativa</th></tr></thead>
              <tbody>
                {profiles.map((p) => {
                  const r = q.data?.rules.find((x) => x.profile_id === p.id)
                  return (
                    <tr key={p.id}>
                      <td><b>{p.nome}</b><br /><small className="muted">{roleLabel(p.role)}</small></td>
                      <td><input className="in pctin" name={`c-${p.id}`} type="number" min={0} max={100} step={0.1} defaultValue={r?.pct_compareceu ?? 0} /></td>
                      <td><input className="in pctin" name={`f-${p.id}`} type="number" min={0} max={100} step={0.1} defaultValue={r?.pct_fechou ?? 0} /></td>
                      <td><input name={`a-${p.id}`} type="checkbox" defaultChecked={r?.ativo ?? true} aria-label={`Comissão ativa para ${p.nome}`} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="fields" style={{ marginTop: 12 }}>
            <Field label="Janela de fechamento (dias após a consulta)" full>
              <input className="in" name="janela" type="number" min={0} max={365} defaultValue={q.data?.janela ?? 30} />
            </Field>
          </div>
          <div className="foot">
            <button type="button" className="btn" onClick={onClose}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>Salvar</button>
          </div>
        </form>
      )}
    </Modal>
  )
}
