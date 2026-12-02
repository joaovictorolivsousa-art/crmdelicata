import { useState, type FormEvent } from 'react'
import { useMe } from '../auth/AuthProvider'
import { Chip, Empty, Field, Loading, Modal, PageHeader, useToast } from '../components/ui'
import { isManager } from '../lib/permissions'
import { useRefresh, useTasks } from '../lib/hooks'
import { deleteRow, saveRow, updateRow } from '../lib/db'
import { errMsg } from '../lib/errors'
import { fmtDate, todayStr } from '../lib/format'
import { PRIORITIES, PRIORITY_TONE, ROLES, labelOf, roleLabel, type Role, type Task } from '../lib/types'

export default function Tasks() {
  const me = useMe()
  const toast = useToast()
  const refresh = useRefresh()
  const manager = isManager(me.role)
  const { data, isLoading } = useTasks()
  const [filter, setFilter] = useState<'todos' | Role>('todos')
  const [showDone, setShowDone] = useState(false)
  const [editing, setEditing] = useState<Task | 'new' | null>(null)
  const t = todayStr()

  const all = (data ?? []).filter((x) => !manager || filter === 'todos' || x.responsavel_role === filter)
  const abertas = all.filter((x) => !x.feita)
  const feitas = all.filter((x) => x.feita)
  const groups: [string, Task[]][] = [
    ['Atrasadas', abertas.filter((x) => x.prazo && x.prazo < t)],
    ['Hoje', abertas.filter((x) => x.prazo === t)],
    ['Próximas', abertas.filter((x) => x.prazo && x.prazo > t)],
    ['Sem prazo', abertas.filter((x) => !x.prazo)],
  ]

  async function toggle(x: Task) {
    try {
      await updateRow('tasks', x.id, { feita: !x.feita })
      refresh('tasks')
    } catch (e) {
      toast(errMsg(e))
    }
  }

  const row = (x: Task) => {
    const late = !x.feita && !!x.prazo && x.prazo < t
    return (
      <div className={`li${x.feita ? ' done' : ''}`} key={x.id}>
        <button className="chk" aria-pressed={x.feita} aria-label="Marcar como concluída" onClick={() => toggle(x)}>
          {x.feita ? '✓' : ''}
        </button>
        <button className="clickable main" onClick={() => setEditing(x)}>
          <strong>{x.titulo}</strong>
          <span>
            {roleLabel(x.responsavel_role)}
            {x.prazo ? ` · ${late ? 'venceu em' : 'até'} ${fmtDate(x.prazo)}` : ''}
            {x.nota ? ` · ${x.nota}` : ''}
          </span>
        </button>
        {!x.feita && <Chip tone={PRIORITY_TONE[x.prioridade]}>{labelOf(PRIORITIES, x.prioridade)}</Chip>}
      </div>
    )
  }

  return (
    <>
      <PageHeader title="Tarefas" sub={manager ? 'Visão de todos os setores.' : 'Tarefas do seu setor e as que você criou.'}>
        <button className="btn btn-primary" onClick={() => setEditing('new')}>Nova tarefa</button>
      </PageHeader>

      {manager && (
        <div className="tools">
          {[{ id: 'todos', label: 'Todos os setores' }, ...ROLES].map((r) => (
            <button key={r.id} className="fchip" aria-pressed={filter === r.id} onClick={() => setFilter(r.id as 'todos' | Role)}>
              {r.label}
            </button>
          ))}
        </div>
      )}

      {isLoading ? (
        <Loading />
      ) : (
        <>
          {abertas.length + feitas.length === 0 && (
            <div className="card">
              <Empty title="Nenhuma tarefa por aqui">Crie lembretes de follow-up, confirmações e pendências.</Empty>
            </div>
          )}
          {groups
            .filter(([, items]) => items.length > 0)
            .map(([title, items]) => (
              <section className="tgrp" key={title}>
                <h3>{title} ({items.length})</h3>
                <div className="card" style={{ padding: '4px 14px' }}>{items.map(row)}</div>
              </section>
            ))}
          {feitas.length > 0 && (
            <section className="tgrp">
              <h3>
                Concluídas ({feitas.length})
                <button className="btn btn-sm" onClick={() => setShowDone((v) => !v)}>{showDone ? 'Ocultar' : 'Mostrar'}</button>
              </h3>
              {showDone && <div className="card" style={{ padding: '4px 14px' }}>{feitas.map(row)}</div>}
            </section>
          )}
        </>
      )}

      {editing && <TaskForm task={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function TaskForm({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const me = useMe()
  const toast = useToast()
  const refresh = useRefresh()
  const [busy, setBusy] = useState(false)
  const canDelete = isManager(me.role) || task?.created_by === me.id

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const g = (k: string) => String(f.get(k) ?? '').trim()
    setBusy(true)
    try {
      const row: Record<string, unknown> = {
        titulo: g('titulo'),
        responsavel_role: g('responsavel_role'),
        prazo: g('prazo') || null,
        prioridade: g('prioridade'),
        nota: g('nota') || null,
      }
      if (!task) row.created_by = me.id
      await saveRow('tasks', task?.id, row)
      refresh('tasks')
      onClose()
    } catch (err) {
      toast(errMsg(err))
      setBusy(false)
    }
  }

  async function remove() {
    if (!task) return
    setBusy(true)
    try {
      await deleteRow('tasks', task.id)
      refresh('tasks')
      onClose()
    } catch (err) {
      toast(errMsg(err))
      setBusy(false)
    }
  }

  return (
    <Modal title={task ? 'Tarefa' : 'Nova tarefa'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="fields">
          <Field label="O que precisa ser feito" full>
            <input className="in" name="titulo" required defaultValue={task?.titulo} />
          </Field>
          <Field label="Responsável (setor)">
            <select className="in" name="responsavel_role" defaultValue={task?.responsavel_role ?? me.role}>
              {ROLES.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Prazo">
            <input className="in" name="prazo" type="date" defaultValue={task?.prazo ?? ''} />
          </Field>
          <Field label="Prioridade">
            <select className="in" name="prioridade" defaultValue={task?.prioridade ?? 'media'}>
              {PRIORITIES.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Relacionado a (paciente, lead…)">
            <input className="in" name="nota" defaultValue={task?.nota ?? ''} />
          </Field>
        </div>
        <div className="foot">
          <div className="left">
            {task && canDelete && (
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
