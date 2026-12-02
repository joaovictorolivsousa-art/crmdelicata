import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMe } from '../auth/AuthProvider'
import Odontogram from '../components/Odontogram'
import { Avatar, Chip, Empty, Field, Loading, Modal, PageHeader, useToast } from '../components/ui'
import { supabase } from '../lib/supabase'
import { deleteRow, insertRow, updateRow } from '../lib/db'
import { errMsg } from '../lib/errors'
import { fmtDate, todayStr } from '../lib/format'
import { brl, FORMAS, parseMoney } from '../lib/finance'
import { useBudgets, useNotes, usePatient, useProcedures, useRefresh, useTeeth } from '../lib/hooks'
import { isManager } from '../lib/permissions'
import {
  BUDGET_LABEL, BUDGET_TONE, CONDICOES, FACES, TOOTH_STATUS, budgetTotal, statusColor,
  type Budget, type Face, type ToothStatus,
} from '../lib/clinical'

type Tab = 'odonto' | 'evolucao' | 'orcamentos'

export default function PatientChart() {
  const { id = '' } = useParams()
  const me = useMe()
  const mgr = isManager(me.role)
  const [tab, setTab] = useState<Tab>('odonto')
  const { data: p, isLoading } = usePatient(id)
  if (isLoading) return <Loading />
  if (!p) return <Empty title="Paciente não encontrado"><Link to="/pacientes">Voltar para pacientes</Link></Empty>
  const tabs: { id: Tab; label: string }[] = [
    { id: 'odonto', label: 'Odontograma' },
    ...(mgr ? [{ id: 'evolucao' as Tab, label: 'Evolução clínica' }] : []),
    { id: 'orcamentos', label: 'Orçamentos' },
  ]
  return (
    <>
      <PageHeader title={p.nome} sub={[p.telefone, p.nascimento ? `Nasc. ${fmtDate(p.nascimento)}` : null, p.tratamento].filter(Boolean).join(' · ') || 'Prontuário'}>
        <Link className="btn" to="/pacientes">← Pacientes</Link>
      </PageHeader>
      <div className="tools">
        {tabs.map((t) => (
          <button key={t.id} className="fchip" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      {tab === 'odonto' && <OdontoTab patientId={id} mgr={mgr} />}
      {tab === 'evolucao' && mgr && <NotesTab patientId={id} />}
      {tab === 'orcamentos' && <BudgetsTab patientId={id} patientName={p.nome} mgr={mgr} />}
    </>
  )
}

/* ---------- Odontograma ---------- */
function OdontoTab({ patientId, mgr }: { patientId: string; mgr: boolean }) {
  const { data: recs = [] } = useTeeth(patientId)
  const { data: procs = [] } = useProcedures()
  const [sel, setSel] = useState<{ dente: number; face: Face | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const refresh = useRefresh()
  const mine = sel ? recs.filter((r) => r.dente === sel.dente) : []

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!sel) return
    const f = new FormData(e.currentTarget)
    const g = (k: string) => String(f.get(k) ?? '').trim()
    setBusy(true)
    try {
      await insertRow('tooth_records', {
        patient_id: patientId, dente: sel.dente, face: g('face') || null, condicao: g('condicao'),
        status: g('status'), procedure_id: g('procedure_id') || null, observacoes: g('observacoes') || null,
      })
      refresh('teeth')
      e.currentTarget.reset()
    } catch (err) { toast(errMsg(err)) }
    setBusy(false)
  }
  const act = async (fn: () => Promise<void>) => { try { await fn(); refresh('teeth') } catch (err) { toast(errMsg(err)) } }

  return (
    <section className="card">
      <h2>Odontograma</h2>
      <div className="legend-row">
        {TOOTH_STATUS.map((s) => <span key={s.id}><i style={{ background: s.color }} />{s.label}</span>)}
        <span>Clique em uma face do dente para selecionar.</span>
      </div>
      <Odontogram records={recs} sel={sel} onPick={(dente, face) => setSel({ dente, face })} />
      {!sel ? (
        <p className="muted">Selecione um dente para ver o histórico{mgr ? ' ou registrar uma condição' : ''}.</p>
      ) : (
        <div style={{ marginTop: 12 }}>
          <h3>Dente {sel.dente}</h3>
          {mine.length === 0 ? <p className="muted">Nenhum registro neste dente.</p> : mine.map((r) => (
            <div className="li" key={r.id}>
              <div className="main">
                <strong>{r.condicao}{r.face ? ` · face ${r.face}` : ' · dente inteiro'}</strong>
                <span>{procs.find((x) => x.id === r.procedure_id)?.nome ?? ''}{r.observacoes ? ` ${r.observacoes}` : ''} · {fmtDate(r.created_at.slice(0, 10))}</span>
              </div>
              <span className="chip" style={{ color: statusColor(r.status) }}>{TOOTH_STATUS.find((s) => s.id === r.status)?.label}</span>
              {mgr && r.status !== 'realizado' && (
                <button className="btn btn-sm" onClick={() => act(() => updateRow('tooth_records', r.id, { status: 'realizado' as ToothStatus }))}>Marcar realizado</button>
              )}
              {mgr && <button className="btn btn-sm btn-danger" onClick={() => window.confirm('Excluir este registro?') && act(() => deleteRow('tooth_records', r.id))}>Excluir</button>}
            </div>
          ))}
          {mgr && (
            <form onSubmit={add} key={`${sel.dente}-${sel.face}`} style={{ marginTop: 12 }}>
              <div className="fields">
                <Field label="Face">
                  <select className="in" name="face" defaultValue={sel.face ?? ''}>
                    <option value="">Dente inteiro</option>
                    {FACES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                  </select>
                </Field>
                <Field label="Condição / procedimento">
                  <select className="in" name="condicao">{CONDICOES.map((c) => <option key={c}>{c}</option>)}</select>
                </Field>
                <Field label="Situação">
                  <select className="in" name="status" defaultValue="planejado">{TOOTH_STATUS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
                </Field>
                <Field label="Procedimento do catálogo (opcional)">
                  <select className="in" name="procedure_id"><option value="">—</option>{procs.filter((x) => x.ativo).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
                </Field>
                <Field label="Observações" full><input className="in" name="observacoes" /></Field>
              </div>
              <div className="foot"><button className="btn btn-primary" disabled={busy}>Registrar no dente {sel.dente}</button></div>
            </form>
          )}
        </div>
      )}
    </section>
  )
}

/* ---------- Evolução clínica ---------- */
function NotesTab({ patientId }: { patientId: string }) {
  const { data = [], isLoading } = useNotes(patientId, true)
  const [txt, setTxt] = useState('')
  const [data_, setData] = useState(todayStr())
  const toast = useToast()
  const refresh = useRefresh()
  async function add(e: FormEvent) {
    e.preventDefault()
    if (!txt.trim()) return
    try { await insertRow('clinical_notes', { patient_id: patientId, data: data_, texto: txt.trim() }); setTxt(''); refresh('notes') }
    catch (err) { toast(errMsg(err)) }
  }
  return (
    <section className="card">
      <h2>Evolução clínica</h2>
      <form onSubmit={add}>
        <div className="fields">
          <Field label="Data"><input className="in" type="date" value={data_} onChange={(e) => setData(e.target.value)} /></Field>
          <Field label="Procedimento realizado / observações" full><textarea className="in" rows={3} value={txt} onChange={(e) => setTxt(e.target.value)} /></Field>
        </div>
        <div className="foot"><button className="btn btn-primary" disabled={!txt.trim()}>Registrar evolução</button></div>
      </form>
      {isLoading ? <Loading /> : data.length === 0 ? <Empty title="Sem registros de evolução" /> : data.map((n) => (
        <div className="note" key={n.id}>
          <small>{fmtDate(n.data)}{n.autor ? ` · ${n.autor.nome}` : ''}</small>
          {n.texto}
          <div><button className="btn btn-sm btn-danger" style={{ marginTop: 6 }} onClick={async () => { if (window.confirm('Excluir esta evolução?')) { try { await deleteRow('clinical_notes', n.id); refresh('notes') } catch (err) { toast(errMsg(err)) } } }}>Excluir</button></div>
        </div>
      ))}
    </section>
  )
}

/* ---------- Orçamentos ---------- */
function BudgetsTab({ patientId, patientName, mgr }: { patientId: string; patientName: string; mgr: boolean }) {
  const { data = [], isLoading } = useBudgets(patientId)
  const [editing, setEditing] = useState<Budget | 'new' | null>(null)
  const toast = useToast()
  const refresh = useRefresh()
  const run = async (fn: () => PromiseLike<unknown>) => {
    try { await fn(); refresh('budgets', 'finance') } catch (err) { toast(errMsg(err)) }
  }
  const approve = (b: Budget) => {
    const n = b.parcelas
    if (!window.confirm(`Aprovar este orçamento (${brl(budgetTotal(b))}) e gerar ${n} parcela${n > 1 ? 's' : ''} no Financeiro?`)) return
    run(async () => { const { error } = await supabase.rpc('approve_budget', { p_budget_id: b.id }); if (error) throw error })
  }
  return (
    <section className="card">
      <div className="rowx" style={{ justifyContent: 'space-between' }}>
        <h2>Orçamentos</h2>
        <button className="btn btn-primary" onClick={() => setEditing('new')}>Novo orçamento</button>
      </div>
      {isLoading ? <Loading /> : data.length === 0 ? <Empty title="Nenhum orçamento">Crie um orçamento a partir do catálogo de procedimentos.</Empty> : data.map((b) => (
        <div className="li" key={b.id}>
          <div className="main">
            <strong>{brl(budgetTotal(b))} · {b.parcelas}x</strong>
            <span>{fmtDate(b.created_at.slice(0, 10))} · {b.items.map((i) => i.descricao).slice(0, 3).join(', ')}{b.items.length > 3 ? '…' : ''}</span>
          </div>
          <Chip tone={BUDGET_TONE[b.status]}>{BUDGET_LABEL[b.status]}</Chip>
          {b.status === 'rascunho' && <button className="btn btn-sm" onClick={() => setEditing(b)}>Editar</button>}
          <button className="btn btn-sm" onClick={() => printBudget(b, patientName)}>Imprimir</button>
          {mgr && b.status === 'rascunho' && <button className="btn btn-sm btn-primary" onClick={() => approve(b)}>Aprovar</button>}
          {b.status === 'rascunho' && <button className="btn btn-sm" onClick={() => run(() => updateRow('budgets', b.id, { status: 'recusado' }))}>Recusar</button>}
          {mgr && b.status === 'recusado' && <button className="btn btn-sm" onClick={() => run(() => updateRow('budgets', b.id, { status: 'rascunho' }))}>Reabrir</button>}
          {mgr && b.status !== 'aprovado' && <button className="btn btn-sm btn-danger" onClick={() => window.confirm('Excluir orçamento?') && run(() => deleteRow('budgets', b.id))}>Excluir</button>}
        </div>
      ))}
      {editing && <BudgetForm patientId={patientId} budget={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </section>
  )
}

interface Row { procedure_id: string; descricao: string; dente: string; qtd: string; valor: string }

function BudgetForm({ patientId, budget, onClose }: { patientId: string; budget: Budget | null; onClose: () => void }) {
  const { data: procs = [] } = useProcedures()
  const toast = useToast()
  const refresh = useRefresh()
  const [rows, setRows] = useState<Row[]>(
    budget ? budget.items.map((i) => ({ procedure_id: i.procedure_id ?? '', descricao: i.descricao, dente: i.dente ?? '', qtd: String(i.qtd), valor: String(i.valor).replace('.', ',') }))
      : [{ procedure_id: '', descricao: '', dente: '', qtd: '1', valor: '' }],
  )
  const [desc, setDesc] = useState(budget ? String(budget.desconto).replace('.', ',') : '0')
  const [busy, setBusy] = useState(false)
  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const total = Math.max(0, rows.reduce((s, r) => s + (Number(r.qtd) || 0) * (parseMoney(r.valor || '0') || 0), 0) - (parseMoney(desc || '0') || 0))

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const g = (k: string) => String(f.get(k) ?? '').trim()
    const items = rows.filter((r) => r.descricao.trim()).map((r) => ({
      procedure_id: r.procedure_id || null, descricao: r.descricao.trim(), dente: r.dente.trim() || null,
      qtd: Math.max(1, Math.floor(Number(r.qtd) || 1)), valor: parseMoney(r.valor || '0'),
    }))
    if (items.length === 0) return toast('Adicione ao menos um procedimento.')
    if (items.some((i) => !(i.valor >= 0))) return toast('Confira os valores dos procedimentos.')
    const desconto = parseMoney(desc || '0')
    if (!(desconto >= 0)) return toast('Desconto inválido.')
    setBusy(true)
    try {
      const row = {
        patient_id: patientId, desconto, parcelas: Number(g('parcelas')) || 1, primeira_parcela: g('primeira_parcela'),
        forma_pagamento: g('forma_pagamento') || null, observacoes: g('observacoes') || null,
      }
      let id = budget?.id
      if (id) {
        await updateRow('budgets', id, row)
        const { error } = await supabase.from('budget_items').delete().eq('budget_id', id)
        if (error) throw error
      } else {
        const { data, error } = await supabase.from('budgets').insert(row).select('id').single()
        if (error) throw error
        id = data.id as string
      }
      const { error } = await supabase.from('budget_items').insert(items.map((i) => ({ ...i, budget_id: id })))
      if (error) throw error
      refresh('budgets')
      onClose()
    } catch (err) { toast(errMsg(err)); setBusy(false) }
  }

  return (
    <Modal title={budget ? 'Editar orçamento' : 'Novo orçamento'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="items-edit">
          {rows.map((r, i) => (
            <div className="ir" key={i}>
              <div>
                <select className="in" value={r.procedure_id} aria-label="Procedimento do catálogo" onChange={(e) => {
                  const pr = procs.find((x) => x.id === e.target.value)
                  set(i, pr ? { procedure_id: pr.id, descricao: pr.nome, valor: String(pr.valor).replace('.', ',') } : { procedure_id: '' })
                }}>
                  <option value="">Procedimento (catálogo)…</option>
                  {procs.filter((x) => x.ativo).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                </select>
                <input className="in" style={{ marginTop: 4 }} placeholder="Descrição" aria-label="Descrição" value={r.descricao} onChange={(e) => set(i, { descricao: e.target.value })} />
              </div>
              <input className="in" placeholder="Dente" aria-label="Dente" value={r.dente} onChange={(e) => set(i, { dente: e.target.value })} />
              <input className="in" type="number" min={1} aria-label="Quantidade" value={r.qtd} onChange={(e) => set(i, { qtd: e.target.value })} />
              <input className="in" inputMode="decimal" placeholder="Valor" aria-label="Valor unitário" value={r.valor} onChange={(e) => set(i, { valor: e.target.value })} />
              <button type="button" className="btn btn-sm" aria-label="Remover item" disabled={rows.length === 1} onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          <div><button type="button" className="btn btn-sm" onClick={() => setRows((x) => [...x, { procedure_id: '', descricao: '', dente: '', qtd: '1', valor: '' }])}>+ Adicionar item</button></div>
        </div>
        <div className="fields">
          <Field label="Desconto (R$)"><input className="in" inputMode="decimal" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
          <Field label="Parcelas"><input className="in" name="parcelas" type="number" min={1} max={36} defaultValue={budget?.parcelas ?? 1} /></Field>
          <Field label="Vencimento da 1ª parcela"><input className="in" name="primeira_parcela" type="date" required defaultValue={budget?.primeira_parcela ?? todayStr()} /></Field>
          <Field label="Forma de pagamento">
            <select className="in" name="forma_pagamento" defaultValue={budget?.forma_pagamento ?? ''}><option value="">—</option>{FORMAS.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="Observações" full><textarea className="in" name="observacoes" defaultValue={budget?.observacoes ?? ''} /></Field>
        </div>
        <div className="foot">
          <div className="left"><strong>Total: {brl(total)}</strong></div>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={busy}>Salvar</button>
        </div>
      </form>
    </Modal>
  )
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
function printBudget(b: Budget, nome: string) {
  const w = window.open('', '_blank')
  if (!w) return
  const rows = b.items.map((i) => `<tr><td>${esc(i.descricao)}${i.dente ? ` <small>(dente ${esc(i.dente)})</small>` : ''}</td><td class="r">${i.qtd}</td><td class="r">${brl(Number(i.valor))}</td><td class="r">${brl(Number(i.qtd) * Number(i.valor))}</td></tr>`).join('')
  w.document.write(`<!doctype html><meta charset="utf-8"><title>Orçamento</title><style>
body{font:14px system-ui,sans-serif;color:#2a1e2b;max-width:760px;margin:32px auto;padding:0 16px}img{height:70px}
table{width:100%;border-collapse:collapse;margin:16px 0}th,td{padding:8px;border-bottom:1px solid #e6dce1;text-align:left}.r{text-align:right}
.tot{font-size:18px;text-align:right;margin-top:8px}small{color:#76677a}</style>
<img src="${location.origin}/logo.png" alt="Delicata Odontologia"><h2>Orçamento</h2>
<p><b>Paciente:</b> ${esc(nome)}<br><b>Data:</b> ${fmtDate(b.created_at.slice(0, 10))}</p>
<table><thead><tr><th>Procedimento</th><th class="r">Qtd</th><th class="r">Unit.</th><th class="r">Subtotal</th></tr></thead><tbody>${rows}</tbody></table>
${Number(b.desconto) > 0 ? `<div class="r">Desconto: − ${brl(Number(b.desconto))}</div>` : ''}
<div class="tot"><b>Total: ${brl(budgetTotal(b))}</b></div>
<p>Condições: ${b.parcelas}x de ${brl(budgetTotal(b) / b.parcelas)}${b.forma_pagamento ? ` · ${esc(b.forma_pagamento)}` : ''}</p>
${b.observacoes ? `<p>${esc(b.observacoes)}</p>` : ''}<p><small>Valores sujeitos a reavaliação clínica. Validade do orçamento: 30 dias.</small></p>
<script>onload=()=>print()</script>`)
  w.document.close()
}
