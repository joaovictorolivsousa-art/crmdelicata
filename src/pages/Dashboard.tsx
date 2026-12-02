import { useMe } from '../auth/AuthProvider'
import { Chip, Empty, Loading, PageHeader } from '../components/ui'
import { Columns, HBars } from '../components/charts'
import { useDash } from '../lib/hooks'
import { fmtDate, longDate, monthShort, pct, todayStr, waLink, weekdayShort, dayNum, whenDays } from '../lib/format'
import { PATIENT_STATUS, ROLES, SOURCES, STAGES, labelOf, roleLabel, type LeadSource, type LeadStage, type PatientStatus, type Role } from '../lib/types'

interface Kpis {
  consultas_hoje: number
  confirmadas_hoje: number
  consultas_proximos_7d: number
  sem_confirmacao_7d: number
  faltas_30d: number
  taxa_comparecimento_30d: number | null
  leads_abertos: number
  leads_novos_7d: number
  leads_contato_atrasado: number
  conversao_90d: number | null
  pacientes_ativos: number
  pacientes_novos_30d: number
  pacientes_para_reativar: number
  tarefas_abertas: number
  tarefas_atrasadas: number
}
interface FunilRow { etapa: LeadStage; qtd: number }
interface OrigemRow { origem: LeadSource; total: number; fechados: number; perdidos: number; abertos: number; taxa_conversao: number | null }
interface MensalRow { mes: string; total: number; concluidas: number; faltas: number; taxa_falta: number | null }
interface DiaRow { dia: string; consultas: number; confirmadas: number; aguardando_confirmacao: number }
interface SetorRow { setor: Role; abertas: number; atrasadas: number; concluidas_30d: number }
interface LeadAtencao { id: string; nome: string; telefone: string | null; origem: LeadSource; interesse: string | null; etapa: LeadStage; proximo_contato: string | null; dias_na_etapa: number }
interface Reativ { id: string; nome: string; telefone: string | null; tratamento: string | null; status: PatientStatus; ultima_visita: string | null; dias_sem_visita: number | null }
interface Aniv { id: string; nome: string; telefone: string | null; dias_ate: number; idade_que_faz: number }

function Tile({ label, value, note, alert }: { label: string; value: string | number; note?: string; alert?: boolean }) {
  return (
    <div className={`tile${alert ? ' alert' : ''}`}>
      <small>{label}</small>
      <b>{value}</b>
      {note && <em>{note}</em>}
    </div>
  )
}

function Wa({ tel }: { tel: string | null }) {
  const href = waLink(tel)
  if (!href) return null
  return (
    <a className="btn btn-sm" href={href} target="_blank" rel="noopener noreferrer">WhatsApp</a>
  )
}

/** Dashboard da Dra. Raquel e do Gerente Operacional. Lê as views vw_dash_* do banco. */
export default function Dashboard() {
  const me = useMe()
  const t = todayStr()
  const hr = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'America/Sao_Paulo' }))
  const greet = hr < 12 ? 'Bom dia' : hr < 18 ? 'Boa tarde' : 'Boa noite'

  const kpis = useDash<Kpis>('vw_dash_kpis')
  const funil = useDash<FunilRow>('vw_dash_funil')
  const origem = useDash<OrigemRow>('vw_dash_leads_origem')
  const mensal = useDash<MensalRow>('vw_dash_agenda_mensal')
  const dias = useDash<DiaRow>('vw_dash_proximos_dias')
  const setores = useDash<SetorRow>('vw_dash_tarefas_setor')
  const atencao = useDash<LeadAtencao>('vw_dash_leads_atencao')
  const reativ = useDash<Reativ>('vw_dash_reativacao')
  const aniv = useDash<Aniv>('vw_dash_aniversariantes')

  const k = kpis.data?.[0]
  const failed = kpis.isError

  if (kpis.isLoading) {
    return (
      <>
        <PageHeader title={`${greet}, ${me.nome}`} sub={longDate(t)} />
        <Loading />
      </>
    )
  }
  if (failed || !k) {
    return (
      <>
        <PageHeader title={`${greet}, ${me.nome}`} sub={longDate(t)} />
        <div className="card">
          <Empty title="Não foi possível carregar a dashboard">
            {failed
              ? 'Confira se o script SQL foi executado por inteiro (views vw_dash_*) e tente de novo.'
              : 'Seu perfil não tem acesso a estes indicadores.'}
          </Empty>
        </div>
      </>
    )
  }

  const funilRows = (funil.data ?? []).map((r) => ({
    label: labelOf(STAGES, r.etapa),
    value: Number(r.qtd),
    muted: r.etapa === 'perdido',
  }))

  const mensalCols = (mensal.data ?? []).map((m) => ({
    key: m.mes,
    label: monthShort(m.mes),
    sub: m.taxa_falta == null ? '' : `${m.taxa_falta}% faltas`,
    parts: [
      { value: Number(m.concluidas), cls: 'p-ok' as const },
      { value: Number(m.faltas), cls: 'p-crit' as const },
      { value: Math.max(0, Number(m.total) - Number(m.concluidas) - Number(m.faltas)), cls: 'p-muted' as const },
    ],
  }))

  const diaCols = (dias.data ?? []).map((d) => ({
    key: d.dia,
    label: d.dia === t ? 'Hoje' : weekdayShort(d.dia),
    sub: `dia ${dayNum(d.dia)}`,
    parts: [
      { value: Number(d.confirmadas), cls: 'p-info' as const },
      { value: Number(d.aguardando_confirmacao), cls: 'p-warn' as const },
    ],
  }))

  const origemRows = origem.data ?? []

  return (
    <>
      <PageHeader title={`${greet}, ${me.nome}`} sub={`${longDate(t)} · Dashboard de ${roleLabel(me.role)}`} />

      <div className="tiles">
        <Tile label="Consultas hoje" value={k.consultas_hoje} note={`${k.confirmadas_hoje} confirmadas ou em andamento`} />
        <Tile
          label="Sem confirmação (7 dias)"
          value={k.sem_confirmacao_7d}
          note={`${k.consultas_proximos_7d} consultas nos próximos 7 dias`}
          alert={k.sem_confirmacao_7d > 0}
        />
        <Tile label="Comparecimento (30 dias)" value={pct(k.taxa_comparecimento_30d)} note={`${k.faltas_30d} faltas no período`} />
        <Tile label="Tarefas atrasadas" value={k.tarefas_atrasadas} note={`${k.tarefas_abertas} abertas no total`} alert={k.tarefas_atrasadas > 0} />
        <Tile label="Leads em aberto" value={k.leads_abertos} note={`${k.leads_novos_7d} novos nos últimos 7 dias`} />
        <Tile label="Contatos atrasados" value={k.leads_contato_atrasado} note="Leads com contato vencido" alert={k.leads_contato_atrasado > 0} />
        <Tile label="Conversão de leads (90 dias)" value={pct(k.conversao_90d)} note="Fechados entre fechados e perdidos" />
        <Tile
          label="Pacientes ativos"
          value={k.pacientes_ativos}
          note={`${k.pacientes_novos_30d} novos em 30 dias · ${k.pacientes_para_reativar} para reativar`}
        />
      </div>

      <div className="grid2">
        <section className="card">
          <h2>Próximos 7 dias</h2>
          <p className="sub">Consultas por dia, confirmadas e aguardando confirmação.</p>
          {diaCols.length === 0 ? (
            <Empty title="Sem consultas nos próximos dias" />
          ) : (
            <Columns
              cols={diaCols}
              legend={[
                { cls: 'p-info', label: 'Confirmadas' },
                { cls: 'p-warn', label: 'Aguardando confirmação' },
              ]}
            />
          )}
        </section>

        <section className="card">
          <h2>Agenda dos últimos 6 meses</h2>
          <p className="sub">Concluídas, faltas e demais status por mês.</p>
          {mensalCols.every((c) => c.parts.every((p) => p.value === 0)) ? (
            <Empty title="Ainda não há consultas no período" />
          ) : (
            <Columns
              cols={mensalCols}
              legend={[
                { cls: 'p-ok', label: 'Concluídas' },
                { cls: 'p-crit', label: 'Faltas' },
                { cls: 'p-muted', label: 'Outros' },
              ]}
            />
          )}
        </section>
      </div>

      <div className="grid2">
        <section className="card">
          <h2>Funil de leads</h2>
          {funilRows.every((r) => r.value === 0) ? <Empty title="Nenhum lead cadastrado" /> : <HBars rows={funilRows} />}
        </section>

        <section className="card">
          <h2>Origem dos leads</h2>
          {origemRows.length === 0 ? (
            <Empty title="Sem leads para analisar" />
          ) : (
            <div className="scroll-x">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Canal</th>
                    <th className="r">Total</th>
                    <th className="r">Abertos</th>
                    <th className="r">Fechados</th>
                    <th className="r">Conversão</th>
                  </tr>
                </thead>
                <tbody>
                  {origemRows.map((o) => (
                    <tr key={o.origem}>
                      <td>{labelOf(SOURCES, o.origem)}</td>
                      <td className="r num">{o.total}</td>
                      <td className="r num">{o.abertos}</td>
                      <td className="r num">{o.fechados}</td>
                      <td className="r num">{pct(o.taxa_conversao)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <h2>Tarefas por setor</h2>
        {(setores.data ?? []).length === 0 ? (
          <Empty title="Sem dados de tarefas" />
        ) : (
          <div className="scroll-x">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Setor</th>
                  <th className="r">Abertas</th>
                  <th className="r">Atrasadas</th>
                  <th className="r">Concluídas (30 dias)</th>
                </tr>
              </thead>
              <tbody>
                {(setores.data ?? []).map((s) => (
                  <tr key={s.setor}>
                    <td>{ROLES.find((r) => r.id === s.setor)?.label ?? s.setor}</td>
                    <td className="r num">{s.abertas}</td>
                    <td className="r num" style={{ color: s.atrasadas > 0 ? 'var(--crit)' : undefined, fontWeight: s.atrasadas > 0 ? 700 : undefined }}>
                      {s.atrasadas}
                    </td>
                    <td className="r num">{s.concluidas_30d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid2">
        <section className="card">
          <h2>Leads que precisam de atenção</h2>
          {(atencao.data ?? []).length === 0 ? (
            <Empty title="Nenhum lead parado" />
          ) : (
            (atencao.data ?? []).slice(0, 8).map((l) => {
              const late = !!l.proximo_contato && l.proximo_contato < t
              return (
                <div className="li" key={l.id}>
                  <div className="main">
                    <strong>{l.nome}</strong>
                    <span>
                      {labelOf(STAGES, l.etapa)} · {l.dias_na_etapa} dias na etapa
                      {l.proximo_contato ? ` · contato ${fmtDate(l.proximo_contato)}` : ''}
                    </span>
                  </div>
                  <Chip tone={late ? 'crit' : 'warn'}>{late ? 'Atrasado' : 'Parado'}</Chip>
                  <Wa tel={l.telefone} />
                </div>
              )
            })
          )}
        </section>

        <section className="card">
          <h2>Pacientes para reativar</h2>
          {(reativ.data ?? []).length === 0 ? (
            <Empty title="Nenhum paciente aguardando retorno" />
          ) : (
            (reativ.data ?? []).slice(0, 8).map((p) => (
              <div className="li" key={p.id}>
                <div className="main">
                  <strong>{p.nome}</strong>
                  <span>
                    {p.tratamento || 'Sem tratamento registrado'}
                    {p.ultima_visita ? ` · última visita ${fmtDate(p.ultima_visita)}` : ' · sem visita registrada'}
                  </span>
                </div>
                <Chip tone="warn">{p.status === 'retorno' ? labelOf(PATIENT_STATUS, p.status) : `${p.dias_sem_visita} dias`}</Chip>
                <Wa tel={p.telefone} />
              </div>
            ))
          )}
        </section>
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <h2>Aniversariantes dos próximos 7 dias</h2>
        {(aniv.data ?? []).length === 0 ? (
          <Empty title="Sem aniversários nesta semana" />
        ) : (
          (aniv.data ?? []).map((a) => (
            <div className="li" key={a.id}>
              <div className="main">
                <strong>{a.nome}</strong>
                <span>Faz {a.idade_que_faz} anos {whenDays(a.dias_ate)}</span>
              </div>
              <Wa tel={a.telefone} />
            </div>
          ))
        )}
      </section>
    </>
  )
}
