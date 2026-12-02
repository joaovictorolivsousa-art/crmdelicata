import { useState, type FormEvent } from 'react'
import { Chip, Field, Loading, Modal, PageHeader, useToast } from '../components/ui'
import { useProfessionals, useProfiles, useRefresh } from '../lib/hooks'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { MODULES } from '../lib/permissions'
import { deleteRow, insertRow, updateRow } from '../lib/db'
import { errMsg } from '../lib/errors'
import { ROLES, roleLabel } from '../lib/types'
import { useQueryClient } from '@tanstack/react-query'

const MOD_LABEL: Record<string, string> = {
  inicio: 'Início',
  leads: 'Funil de leads',
  pacientes: 'Pacientes',
  agenda: 'Agenda',
  tarefas: 'Tarefas',
  equipe: 'Equipe',
}

export default function Team() {
  const toast = useToast()
  const qc = useQueryClient()
  const refresh = useRefresh()
  const profiles = useProfiles()
  const profs = useProfessionals()
  const [adding, setAdding] = useState(false)

  const reload = (key: string) => qc.invalidateQueries({ queryKey: [key] })

  async function toggleActive(id: string, ativo: boolean) {
    try {
      await updateRow('professionals', id, { ativo: !ativo })
      reload('professionals')
    } catch (e) {
      toast(errMsg(e))
    }
  }
  async function toggleUser(id: string, ativo: boolean) {
    try {
      await updateRow('profiles', id, { ativo: !ativo })
      reload('profiles')
      refresh()
    } catch (e) {
      toast(errMsg(e))
    }
  }

  return (
    <>
      <PageHeader title="Equipe e acessos" sub="Quem usa o CRM e o que cada perfil enxerga." />

      <div className="team">
        {ROLES.map((r) => {
          const all = r.id === 'gerente' || r.id === 'dona'
          const users = (profiles.data ?? []).filter((p) => p.role === r.id)
          return (
            <section className="card" key={r.id} style={{ display: 'grid', gap: 10 }}>
              <div>
                <b style={{ fontSize: 17 }}>{r.label}</b>
                <br />
                <span className="muted">{r.setor}</span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {MODULES[r.id].map((m) => (
                  <Chip key={m} tone={all ? 'acc' : undefined}>{m === 'inicio' && all ? 'Dashboard' : MOD_LABEL[m]}</Chip>
                ))}
              </div>
              <p className="muted" style={{ fontSize: 13 }}>
                {all ? 'Enxerga os dados de todos os setores.' : 'Enxerga os dados do próprio setor e as tarefas atribuídas a ele.'}
              </p>
              {profiles.isLoading ? (
                <Loading />
              ) : users.length === 0 ? (
                <p className="muted" style={{ fontSize: 13 }}>Nenhum usuário neste perfil.</p>
              ) : (
                users.map((u) => (
                  <div className="li" key={u.id} style={{ padding: '6px 0' }}>
                    <div className="main">
                      <strong>{u.nome}</strong>
                    </div>
                    <Chip tone={u.ativo ? 'ok' : undefined}>{u.ativo ? 'Ativo' : 'Desativado'}</Chip>
                    <button className="btn btn-sm" onClick={() => toggleUser(u.id, u.ativo)}>
                      {u.ativo ? 'Desativar' : 'Reativar'}
                    </button>
                  </div>
                ))
              )}
            </section>
          )
        })}
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <h2>
          Profissionais da agenda <button className="btn btn-sm" onClick={() => setAdding(true)}>Adicionar</button>
        </h2>
        {profs.isLoading ? (
          <Loading />
        ) : (
          (profs.data ?? []).map((p) => (
            <div className="li" key={p.id}>
              <div className="main">
                <strong>{p.nome}</strong>
                <span>{p.especialidade || 'Sem especialidade'}</span>
              </div>
              <Chip tone={p.ativo ? 'ok' : undefined}>{p.ativo ? 'Ativo' : 'Inativo'}</Chip>
              <button className="btn btn-sm" onClick={() => toggleActive(p.id, p.ativo)}>
                {p.ativo ? 'Desativar' : 'Reativar'}
              </button>
            </div>
          ))
        )}
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <h2>Novos usuários</h2>
        <p className="muted">
          Para liberar o acesso de uma pessoa, crie o login em Authentication &gt; Users no Supabase e cadastre o perfil
          ({ROLES.map((r) => roleLabel(r.id)).join(', ')}) conforme o passo 10 do script SQL.
        </p>
      </section>

      <AccessCard />

      {adding && <ProfessionalForm onClose={() => setAdding(false)} onSaved={() => reload('professionals')} />}
    </>
  )
}

function ProfessionalForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true)
    try {
      await insertRow('professionals', {
        nome: String(f.get('nome') ?? '').trim(),
        especialidade: String(f.get('especialidade') ?? '').trim() || null,
      })
      onSaved()
      onClose()
    } catch (err) {
      toast(errMsg(err))
      setBusy(false)
    }
  }

  return (
    <Modal title="Novo profissional" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="fields">
          <Field label="Nome" full>
            <input className="in" name="nome" required />
          </Field>
          <Field label="Especialidade" full>
            <input className="in" name="especialidade" />
          </Field>
        </div>
        <div className="foot">
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>Salvar</button>
        </div>
      </form>
    </Modal>
  )
}

interface AllowedIp { id: string; ip: string; descricao: string | null }

/** Restringe o login de Recepção, CRC etc. à internet da clínica. Gerente e Dra. Raquel nunca são bloqueados. */
function AccessCard() {
  const toast = useToast()
  const qc = useQueryClient()
  const [ip, setIp] = useState('')
  const [desc, setDesc] = useState('')
  const q = useQuery({
    queryKey: ['access-admin'],
    queryFn: async () => {
      const [s, l, st] = await Promise.all([
        supabase.from('access_settings').select('restringir_por_ip').limit(1),
        supabase.from('allowed_ips').select('id,ip,descricao').order('created_at'),
        supabase.rpc('access_status'),
      ])
      if (s.error) throw s.error
      if (l.error) throw l.error
      const row = Array.isArray(st.data) ? st.data[0] : st.data
      return {
        on: Boolean(s.data?.[0]?.restringir_por_ip),
        ips: (l.data ?? []) as AllowedIp[],
        myIp: (row?.ip as string | null | undefined) ?? null,
      }
    },
  })
  const reload = () => qc.invalidateQueries({ queryKey: ['access-admin'] })
  const d = q.data

  async function toggle() {
    if (!d) return
    if (!d.on) {
      if (!d.myIp) { toast('Não foi possível identificar seu IP. Não ative a restrição agora.'); return }
      if (d.ips.length === 0 && !window.confirm('Nenhum IP foi liberado ainda: só Gerente e Dra. Raquel conseguirão entrar. Ativar mesmo assim?')) return
    }
    const { error } = await supabase.from('access_settings').update({ restringir_por_ip: !d.on }).eq('id', true)
    if (error) { toast(errMsg(error)); return }
    reload()
    toast(d.on ? 'Restrição desativada.' : 'Restrição ativada.')
  }
  async function add() {
    const value = ip.trim()
    if (!value) return
    try {
      await insertRow('allowed_ips', { ip: value, descricao: desc.trim() || null })
      setIp(''); setDesc(''); reload()
    } catch (e) {
      toast(/inet|invalid|sintaxe/i.test(errMsg(e)) ? 'IP inválido. Use algo como 200.150.10.20.' : errMsg(e))
    }
  }
  async function remove(id: string) {
    try { await deleteRow('allowed_ips', id); reload() } catch (e) { toast(errMsg(e)) }
  }

  return (
    <section className="card" style={{ marginTop: 16, display: 'grid', gap: 10 }}>
      <h2>Acesso por localização</h2>
      {q.isLoading ? <Loading /> : q.error || !d ? (
        <p className="muted">Rode o script delicata_acesso_ip.sql no Supabase para usar este recurso.</p>
      ) : (
        <>
          <p className="muted" style={{ margin: 0 }}>
            Com a restrição ativa, Recepção, CRC e demais perfis só acessam dados conectados a um IP liberado abaixo.
            Gerente e Dra. Raquel entram de qualquer lugar. Se a operadora trocar o IP da clínica, a equipe fica bloqueada até
            você atualizar a lista; por isso a clínica precisa ter IP fixo.
          </p>
          <div className="li" style={{ padding: '6px 0' }}>
            <div className="main">
              <strong>Restrição por IP</strong>
              <span>Seu IP agora: {d.myIp ?? 'não identificado'}</span>
            </div>
            <Chip tone={d.on ? 'ok' : undefined}>{d.on ? 'Ativa' : 'Desligada'}</Chip>
            <button className="btn btn-sm" onClick={toggle}>{d.on ? 'Desativar' : 'Ativar'}</button>
          </div>
          {d.ips.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nenhum IP liberado.</p> : d.ips.map((r) => (
            <div className="li" key={r.id} style={{ padding: '6px 0' }}>
              <div className="main"><strong>{r.ip.replace(/\/(32|128)$/, '')}</strong><span>{r.descricao || 'Sem descrição'}</span></div>
              <button className="btn btn-sm" onClick={() => remove(r.id)}>Remover</button>
            </div>
          ))}
          <div className="rowx">
            <input className="in" placeholder="IP da clínica (ex.: 200.150.10.20)" value={ip} onChange={(e) => setIp(e.target.value)} />
            <input className="in" placeholder="Descrição (opcional)" value={desc} onChange={(e) => setDesc(e.target.value)} />
            <button className="btn btn-primary btn-sm" onClick={add}>Liberar IP</button>
            {d.myIp && <button className="btn btn-sm" onClick={() => setIp(d.myIp!)}>Usar meu IP atual</button>}
          </div>
        </>
      )}
    </section>
  )
}
