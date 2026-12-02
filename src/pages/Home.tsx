import { Link } from 'react-router-dom'
import { useMe } from '../auth/AuthProvider'
import { Chip, Empty, PageHeader } from '../components/ui'
import { canAccess } from '../lib/permissions'
import { useAppointmentsDay, useLeads, useTasks } from '../lib/hooks'
import { fmtDate, hhmm, longDate, todayStr } from '../lib/format'
import { APPT_STATUS, APPT_TONE, labelOf, roleLabel } from '../lib/types'

/** Início do CRC e da Recepcionista: só o que importa para o setor. */
export default function Home() {
  const me = useMe()
  const t = todayStr()
  const hr = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'America/Sao_Paulo' }))
  const greet = hr < 12 ? 'Bom dia' : hr < 18 ? 'Boa tarde' : 'Boa noite'

  const wantsLeads = canAccess(me.role, 'leads')
  const appts = useAppointmentsDay(t)
  const leads = useLeads(wantsLeads)
  const tasks = useTasks()

  const hoje = appts.data ?? []
  const confirmadas = hoje.filter((a) => ['confirmado', 'chegou', 'atendimento', 'concluido'].includes(a.status)).length
  const aguardando = hoje.filter((a) => a.status === 'chegou').length
  const abertos = (leads.data ?? []).filter((l) => l.etapa !== 'fechado' && l.etapa !== 'perdido')
  const contatosHoje = abertos.filter((l) => l.proximo_contato && l.proximo_contato <= t)
  const minhas = (tasks.data ?? []).filter((x) => !x.feita)
  const atrasadas = minhas.filter((x) => x.prazo && x.prazo < t)

  const tiles =
    me.role === 'crc'
      ? [
          ['Leads em aberto', abertos.length, false],
          ['Contatos para hoje', contatosHoje.length, contatosHoje.length > 0],
          ['Consultas hoje', hoje.length, false],
          ['Tarefas atrasadas', atrasadas.length, atrasadas.length > 0],
        ]
      : [
          ['Consultas hoje', hoje.length, false],
          ['Confirmadas', `${confirmadas} de ${hoje.length}`, false],
          ['Aguardando atendimento', aguardando, false],
          ['Tarefas atrasadas', atrasadas.length, atrasadas.length > 0],
        ]

  return (
    <>
      <PageHeader title={`${greet}, ${me.nome}`} sub={`${longDate(t)} · ${roleLabel(me.role)}`} />
      <div className="tiles">
        {tiles.map(([label, value, alert]) => (
          <div key={String(label)} className={`tile${alert ? ' alert' : ''}`}>
            <small>{label}</small>
            <b>{value}</b>
          </div>
        ))}
      </div>

      <div className="grid2">
        <section className="card">
          <h2>
            Agenda de hoje <Link className="btn btn-sm" to="/agenda">Abrir agenda</Link>
          </h2>
          {hoje.length === 0 ? (
            <Empty title="Nenhuma consulta hoje" />
          ) : (
            hoje.slice(0, 8).map((a) => (
              <div className="li" key={a.id}>
                <time className="num" style={{ font: '500 18px var(--font-display)', width: 52 }}>{hhmm(a.hora)}</time>
                <div className="main">
                  <strong>{a.patient?.nome ?? a.lead?.nome ?? '—'}</strong>
                  <span>{a.procedimento}</span>
                </div>
                <Chip tone={APPT_TONE[a.status]}>{labelOf(APPT_STATUS, a.status)}</Chip>
              </div>
            ))
          )}
        </section>

        <section className="card">
          <h2>Para fazer</h2>
          {atrasadas.length + contatosHoje.length === 0 ? (
            <Empty title="Nada pendente por aqui" />
          ) : (
            <>
              {atrasadas.slice(0, 5).map((x) => (
                <div className="li" key={x.id}>
                  <div className="main">
                    <strong>{x.titulo}</strong>
                    <span>Tarefa atrasada desde {fmtDate(x.prazo)}</span>
                  </div>
                  <Chip tone="crit">Atrasada</Chip>
                </div>
              ))}
              {contatosHoje.slice(0, 5).map((l) => (
                <div className="li" key={l.id}>
                  <div className="main">
                    <strong>{l.nome}</strong>
                    <span>Lead: contato previsto para {fmtDate(l.proximo_contato)}</span>
                  </div>
                  <Chip tone="warn">Contatar</Chip>
                </div>
              ))}
            </>
          )}
        </section>
      </div>
    </>
  )
}
