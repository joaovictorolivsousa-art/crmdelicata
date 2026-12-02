import { useMemo, useState, type FormEvent } from 'react'
import { Chip, Empty, Field, Loading, Modal, PageHeader, useToast } from '../components/ui'
import { deleteRow, saveRow } from '../lib/db'
import { errMsg } from '../lib/errors'
import { brl, parseMoney } from '../lib/finance'
import { useProcedures, useRefresh } from '../lib/hooks'
import type { Procedure } from '../lib/clinical'

export default function Procedures() {
  const { data = [], isLoading } = useProcedures()
  const [editing, setEditing] = useState<Procedure | 'new' | null>(null)
  const [q, setQ] = useState('')
  const groups = useMemo(() => {
    const term = q.trim().toLowerCase()
    const list = term
      ? data.filter((p) => `${p.codigo ?? ''} ${p.nome} ${p.categoria}`.toLowerCase().includes(term))
      : data
    const map = new Map<string, Procedure[]>()
    for (const p of list) map.set(p.categoria, [...(map.get(p.categoria) ?? []), p])
    return [...map.entries()]
  }, [data, q])
  return (
    <>
      <PageHeader title="Procedimentos" sub="Tabela PARTICULAR: catálogo e valores usados nos orçamentos">
        <button className="btn btn-primary" onClick={() => setEditing('new')}>Novo procedimento</button>
      </PageHeader>
      <input className="in" type="search" placeholder="Buscar por nome, código ou categoria" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 12 }} />
      {isLoading ? <section className="card"><Loading /></section> : data.length === 0 ? <section className="card"><Empty title="Catálogo vazio" /></section> : groups.length === 0 ? <section className="card"><Empty title="Nada encontrado" /></section> : groups.map(([cat, items]) => (
        <section className="card" key={cat} style={{ marginBottom: 12 }}>
          <div className="li"><div className="main"><strong>{cat}</strong><span>{items.length} procedimentos</span></div></div>
          {items.map((p) => (
            <div className="li row-click" key={p.id} onClick={() => setEditing(p)}>
              <div className="main"><strong>{p.nome}</strong><span>{p.codigo ? `Cód. ${p.codigo}` : 'Sem código'}</span></div>
              {!p.ativo && <Chip tone="warn">Inativo</Chip>}
              <strong>{Number(p.valor) > 0 ? brl(Number(p.valor)) : 'Definir valor'}</strong>
            </div>
          ))}
        </section>
      ))}
      {editing && <Form proc={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function Form({ proc, onClose }: { proc: Procedure | null; onClose: () => void }) {
  const toast = useToast()
  const refresh = useRefresh()
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const g = (k: string) => String(f.get(k) ?? '').trim()
    const valor = parseMoney(g('valor') || '0')
    if (!(valor >= 0)) return toast('Valor inválido.')
    setBusy(true)
    try {
      await saveRow('procedures', proc?.id, { codigo: g('codigo') || null, nome: g('nome'), categoria: g('categoria') || 'Geral', valor, ativo: g('ativo') === 'sim' })
      refresh('procedures'); onClose()
    } catch (err) { toast(errMsg(err)); setBusy(false) }
  }
  async function remove() {
    if (!proc || !window.confirm('Excluir procedimento? Orçamentos antigos mantêm a descrição.')) return
    try { await deleteRow('procedures', proc.id); refresh('procedures'); onClose() } catch (err) { toast(errMsg(err)) }
  }
  return (
    <Modal title={proc ? 'Procedimento' : 'Novo procedimento'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="fields">
          <Field label="Código"><input className="in" name="codigo" defaultValue={proc?.codigo ?? ''} /></Field>
          <Field label="Nome" full><input className="in" name="nome" required defaultValue={proc?.nome} /></Field>
          <Field label="Categoria"><input className="in" name="categoria" defaultValue={proc?.categoria ?? 'Geral'} /></Field>
          <Field label="Valor (R$)"><input className="in" name="valor" inputMode="decimal" defaultValue={proc ? String(proc.valor).replace('.', ',') : ''} /></Field>
          <Field label="Ativo"><select className="in" name="ativo" defaultValue={proc?.ativo === false ? 'nao' : 'sim'}><option value="sim">Sim</option><option value="nao">Não</option></select></Field>
        </div>
        <div className="foot">
          <div className="left">{proc && <button type="button" className="btn btn-danger" onClick={remove}>Excluir</button>}</div>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={busy}>Salvar</button>
        </div>
      </form>
    </Modal>
  )
}
