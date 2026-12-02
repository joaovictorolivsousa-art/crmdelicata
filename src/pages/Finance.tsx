import { useMemo, useState, type FormEvent } from 'react'
import { useMe } from '../auth/AuthProvider'
import { Chip, Empty, Field, Loading, Modal, PageHeader, useToast } from '../components/ui'
import { Columns, HBars } from '../components/charts'
import { useAllPatients, useFinance, useRefresh } from '../lib/hooks'
import { deleteRow, saveRow, updateRow } from '../lib/db'
import { errMsg } from '../lib/errors'
import { fmtDate, todayStr } from '../lib/format'
import {
  CAT_DESPESA, CAT_RECEITA, FIN_STATUS, FIN_STATUS_TONE, FIN_TIPOS, FORMAS,
  brl, monthKey, monthLabel, parseMoney, shiftMonth, type FinEntry, type FinTipo,
} from '../lib/finance'
import { labelOf, roleLabel } from '../lib/types'

const val = (e: FinEntry) => Number(e.valor)

export default function Finance() {
  const me = useMe()
  const t = todayStr()
  const cur = monthKey(t)
  const [mes, setMes] = useState(cur)
  const [tipo, setTipo] = useState<'todos' | FinTipo>('todos')
  const [status, setStatus] = useState<'todos' | 'pago' | 'pendente'>('todos')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<FinEntry | 'new' | null>(null)
  const toast = useToast()
  const refresh = useRefresh()

  // 6 meses até o mês selecionado (para o gráfico); a lista usa só o mês escolhido.
  const from = `${shiftMonth(mes, -5)}-01`
  const to = `${shiftMonth(mes, 1)}-01`
  const { data, isLoading } = useFinance(from, to)
  const all = (data ?? []).filter((e) => e.data < to)

  const calc = useMemo(() => {
    const sum = (list: FinEntry[], tp: FinTipo, st?: 'pago' | 'pendente') =>
      list.filter((e) => e.tipo === tp && (!st || e.status === st)).reduce((s, e) => s + val(e), 0)
    const doMes = all.filter((e) => monthKey(e.data) === mes)
    const meses = Array.from({ length: 6 }, (_, i) => shiftMonth(mes, i - 5))
    const cols = meses.map((k) => {
      const l = all.filter((e) => monthKey(e.data) === k)
      const r = sum(l, 'receita', 'pago')
      const d = sum(l, 'despesa', 'pago')
      return { key: k, label: monthLabel(k).slice(0, 3), sub: brl(r - d), parts: [{ value: r, cls: 'p-ok' as const }, { value: d, cls: 'p-crit' as const }] }
    })
    const porCat = (tp: FinTipo) => {
      const m = new Map<string, number>()
      doMes.filter((e) => e.tipo === tp && e.status === 'pago').forEach((e) => m.set(e.categoria, (m.get(e.categoria) ?? 0) + val(e)))
      return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label, value: Math.round(value) }))
    }
    const rec = sum(doMes, 'receita', 'pago')
    const des = sum(doMes, 'despesa', 'pago')
    return {
      doMes, cols, rec, des, res: rec - des,
      aReceber: sum(doMes, 'receita', 'pendente'),
      aPagar: sum(doMes, 'despesa', 'pendente'),
      atrasadas: doMes.filter((e) => e.status === 'pendente' && e.data < t).length,
      catRec: porCat('receita'), catDes: porCat('despesa'),
    }
  }, [all, mes, t])

  const lista = calc.doMes.filter(
    (e) =>
      (tipo === 'todos' || e.tipo === tipo) &&
      (status === 'todos' || e.status === status) &&
      (!q.trim() || `${e.descricao} ${e.categoria} ${e.patient?.nome ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())),
  )

  async function marcarPago(e: FinEntry) {
    try {
      await updateRow('finance_entries', e.id, { status: e.status === 'pago' ? 'pendente' : 'pago' })
      refresh('finance')
    } catch (err) {
      toast(errMsg(err))
    }
  }

  function exportCsv() {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`
    const rows = [['Data', 'Tipo', 'Descrição', 'Categoria', 'Valor', 'Status', 'Pago em', 'Forma', 'Paciente']].concat(
      lista.map((e) => [e.data, e.tipo, e.descricao, e.categoria, val(e).toFixed(2).replace('.', ','), e.status, e.pago_em ?? '', e.forma_pagamento ?? '', e.patient?.nome ?? '']),
    )
    const blob = new Blob(['\ufeff' + rows.map((r) => r.map(esc).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `financeiro-${mes}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <>
      <PageHeader title="Financeiro" sub={`Visão exclusiva de ${roleLabel('dona')} e ${roleLabel('gerente')} · ${me.nome}`}>
        <div className="mnav">
          <button className="btn btn-sm" aria-label="Mês anterior" onClick={() => setMes(shiftMonth(mes, -1))}>‹</button>
          <b>{monthLabel(mes)}</b>
          <button className="btn btn-sm" aria-label="Próximo mês" onClick={() => setMes(shiftMonth(mes, 1))}>›</button>
        </div>
        <button className="btn" onClick={exportCsv} disabled={lista.length === 0}>Exportar CSV</button>
        <button className="btn btn-primary" onClick={() => setEditing('new')}>Novo lançamento</button>
      </PageHeader>

      {isLoading ? (
        <Loading />
      ) : (
        <>
          <div className="tiles">
            <div className="tile"><small>Receita recebida</small><b>{brl(calc.rec)}</b><em>{brl(calc.aReceber)} a receber no mês</em></div>
            <div className="tile"><small>Despesas pagas</small><b>{brl(calc.des)}</b><em>{brl(calc.aPagar)} a pagar no mês</em></div>
            <div className={`tile ${calc.res >= 0 ? 'good' : 'alert'}`}><small>Resultado do mês</small><b>{brl(calc.res)}</b><em>{calc.rec > 0 ? `Margem de ${Math.round((calc.res / calc.rec) * 100)}%` : 'Recebido menos pago'}</em></div>
            <div className={`tile${calc.atrasadas > 0 ? ' alert' : ''}`}><small>Pendências vencidas</small><b>{calc.atrasadas}</b><em>Lançamentos pendentes com data passada</em></div>
          </div>

          <div className="grid2">
            <section className="card">
              <h2>Últimos 6 meses</h2>
              <p className="sub">Receita recebida e despesas pagas; abaixo de cada mês, o resultado.</p>
              {calc.cols.every((c) => c.parts.every((p) => p.value === 0)) ? (
                <Empty title="Sem lançamentos pagos no período" />
              ) : (
                <Columns cols={calc.cols} legend={[{ cls: 'p-ok', label: 'Receitas' }, { cls: 'p-crit', label: 'Despesas' }]} />
              )}
            </section>
            <section className="card">
              <h2>Por categoria (R$, mês selecionado)</h2>
              <p className="sub">Somente lançamentos pagos.</p>
              {calc.catRec.length + calc.catDes.length === 0 ? (
                <Empty title="Nada pago neste mês" />
              ) : (
                <>
                  {calc.catRec.length > 0 && <><b>Receitas</b><HBars rows={calc.catRec} /></>}
                  {calc.catDes.length > 0 && <><b style={{ display: 'block', marginTop: 12 }}>Despesas</b><HBars rows={calc.catDes.map((r) => ({ ...r, muted: true }))} /></>}
                </>
              )}
            </section>
          </div>

          <section className="card" style={{ marginTop: 16 }}>
            <h2>Lançamentos</h2>
            <div className="tools">
              {[{ id: 'todos', label: 'Todos' }, ...FIN_TIPOS].map((o) => (
                <button key={o.id} className="fchip" aria-pressed={tipo === o.id} onClick={() => setTipo(o.id as 'todos' | FinTipo)}>{o.label}</button>
              ))}
              {[{ id: 'todos', label: 'Qualquer status' }, ...FIN_STATUS].map((o) => (
                <button key={o.id} className="fchip" aria-pressed={status === o.id} onClick={() => setStatus(o.id as 'todos' | 'pago' | 'pendente')}>{o.label}</button>
              ))}
              <input className="in" placeholder="Buscar descrição, categoria ou paciente" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            {lista.length === 0 ? (
              <Empty title="Nenhum lançamento">Use “Novo lançamento” para registrar receitas e despesas.</Empty>
            ) : (
              <div className="scroll-x">
                <table className="tbl">
                  <thead>
                    <tr><th>Data</th><th>Descrição</th><th>Categoria</th><th className="r">Valor</th><th>Status</th><th /></tr>
                  </thead>
                  <tbody>
                    {lista.map((e) => (
                      <tr key={e.id}>
                        <td>{fmtDate(e.data)}</td>
                        <td>
                          <button className="clickable" onClick={() => setEditing(e)}>
                            <strong>{e.descricao}</strong>
                          </button>
                          {e.patient && <div className="muted">{e.patient.nome}</div>}
                        </td>
                        <td>{e.categoria}</td>
                        <td className="r num" style={{ color: e.tipo === 'despesa' ? 'var(--crit)' : 'var(--ok)', fontWeight: 600 }}>
                          {e.tipo === 'despesa' ? '− ' : '+ '}{brl(val(e))}
                        </td>
                        <td><Chip tone={e.status === 'pendente' && e.data < t ? 'crit' : FIN_STATUS_TONE[e.status]}>{e.status === 'pendente' && e.data < t ? 'Vencido' : labelOf(FIN_STATUS, e.status)}</Chip></td>
                        <td className="r">
                          <button className="btn btn-sm" onClick={() => marcarPago(e)}>{e.status === 'pago' ? 'Reabrir' : e.tipo === 'receita' ? 'Recebido' : 'Pago'}</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {editing && <EntryForm entry={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function EntryForm({ entry, onClose }: { entry: FinEntry | null; onClose: () => void }) {
  const toast = useToast()
  const refresh = useRefresh()
  const patients = useAllPatients()
  const [tp, setTp] = useState<FinTipo>(entry?.tipo ?? 'receita')
  const [busy, setBusy] = useState(false)
  const cats = tp === 'receita' ? CAT_RECEITA : CAT_DESPESA

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault()
    const f = new FormData(ev.currentTarget)
    const g = (k: string) => String(f.get(k) ?? '').trim()
    const valor = parseMoney(g('valor'))
    if (!(valor > 0)) return toast('Informe um valor maior que zero.')
    setBusy(true)
    try {
      await saveRow('finance_entries', entry?.id, {
        tipo: tp, descricao: g('descricao'), categoria: g('categoria'), valor,
        data: g('data'), status: g('status'), forma_pagamento: g('forma_pagamento') || null,
        patient_id: tp === 'receita' ? g('patient_id') || null : null, observacoes: g('observacoes') || null,
      })
      refresh('finance')
      onClose()
    } catch (err) {
      toast(errMsg(err))
      setBusy(false)
    }
  }

  async function remove() {
    if (!entry || !window.confirm('Excluir este lançamento?')) return
    setBusy(true)
    try {
      await deleteRow('finance_entries', entry.id)
      refresh('finance')
      onClose()
    } catch (err) {
      toast(errMsg(err))
      setBusy(false)
    }
  }

  return (
    <Modal title={entry ? 'Lançamento' : 'Novo lançamento'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="fields">
          <Field label="Tipo">
            <select className="in" value={tp} onChange={(e) => setTp(e.target.value as FinTipo)}>
              {FIN_TIPOS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="Categoria">
            <select className="in" name="categoria" key={tp} defaultValue={entry?.tipo === tp ? entry.categoria : cats[0]}>
              {cats.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Descrição" full>
            <input className="in" name="descricao" required defaultValue={entry?.descricao} />
          </Field>
          <Field label="Valor (R$)">
            <input className="in" name="valor" inputMode="decimal" required placeholder="0,00" defaultValue={entry ? String(val(entry)).replace('.', ',') : ''} />
          </Field>
          <Field label="Data (vencimento)">
            <input className="in" name="data" type="date" required defaultValue={entry?.data ?? todayStr()} />
          </Field>
          <Field label="Status">
            <select className="in" name="status" defaultValue={entry?.status ?? 'pendente'}>
              {FIN_STATUS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="Forma de pagamento">
            <select className="in" name="forma_pagamento" defaultValue={entry?.forma_pagamento ?? ''}>
              <option value="">—</option>
              {FORMAS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          {tp === 'receita' && (
            <Field label="Paciente (opcional)" full>
              <select className="in" name="patient_id" defaultValue={entry?.patient_id ?? ''}>
                <option value="">—</option>
                {(patients.data ?? []).sort((a, b) => a.nome.localeCompare(b.nome)).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </Field>
          )}
          <Field label="Observações" full>
            <textarea className="in" name="observacoes" defaultValue={entry?.observacoes ?? ''} />
          </Field>
        </div>
        <div className="foot">
          <div className="left">
            {entry && <button type="button" className="btn btn-danger" disabled={busy} onClick={remove}>Excluir</button>}
          </div>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>Salvar</button>
        </div>
      </form>
    </Modal>
  )
}
