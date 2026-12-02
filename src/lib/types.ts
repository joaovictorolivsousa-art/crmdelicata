export type Role = 'crc' | 'gerente' | 'dona' | 'recepcao'
export type LeadStage = 'novo' | 'contato' | 'agendado' | 'orcamento' | 'fechado' | 'perdido'
export type LeadSource = 'instagram' | 'indicacao' | 'google' | 'whatsapp' | 'passante' | 'convenio' | 'outro'
export type PatientStatus = 'ativo' | 'tratamento' | 'retorno' | 'inativo'
export type ApptStatus =
  | 'agendado'
  | 'confirmado'
  | 'chegou'
  | 'atendimento'
  | 'concluido'
  | 'faltou'
  | 'remarcado'
export type Priority = 'alta' | 'media' | 'baixa'
export type Tone = 'ok' | 'warn' | 'crit' | 'info' | 'acc'

export interface Option<T extends string = string> {
  id: T
  label: string
}

export const ROLES: { id: Role; label: string; setor: string }[] = [
  { id: 'crc', label: 'CRC', setor: 'Relacionamento com o cliente' },
  { id: 'gerente', label: 'Gerente Operacional', setor: 'Operação da clínica' },
  { id: 'dona', label: 'Dra. Raquel (Proprietária)', setor: 'Direção clínica' },
  { id: 'recepcao', label: 'Recepcionista', setor: 'Recepção' },
]
export const roleLabel = (r: Role) => ROLES.find((x) => x.id === r)?.label ?? r

export const STAGES: Option<LeadStage>[] = [
  { id: 'novo', label: 'Novo' },
  { id: 'contato', label: 'Em contato' },
  { id: 'agendado', label: 'Avaliação agendada' },
  { id: 'orcamento', label: 'Orçamento enviado' },
  { id: 'fechado', label: 'Fechado' },
  { id: 'perdido', label: 'Perdido' },
]
export const SOURCES: Option<LeadSource>[] = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'indicacao', label: 'Indicação' },
  { id: 'google', label: 'Google' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'passante', label: 'Passante' },
  { id: 'convenio', label: 'Convênio / empresa' },
  { id: 'outro', label: 'Outro' },
]
export const INTERESTS = [
  'Avaliação',
  'Limpeza',
  'Clareamento',
  'Ortodontia',
  'Lentes de contato',
  'Implante',
  'Prótese',
  'Harmonização',
  'Outro',
]
export const PROCEDURES = [
  'Avaliação',
  'Limpeza',
  'Restauração',
  'Canal',
  'Extração',
  'Clareamento',
  'Manutenção ortodôntica',
  'Implante',
  'Lentes de contato',
  'Retorno',
]
export const PATIENT_STATUS: Option<PatientStatus>[] = [
  { id: 'ativo', label: 'Ativo' },
  { id: 'tratamento', label: 'Em tratamento' },
  { id: 'retorno', label: 'Retorno pendente' },
  { id: 'inativo', label: 'Inativo' },
]
export const PATIENT_TONE: Record<PatientStatus, Tone | undefined> = {
  ativo: 'ok',
  tratamento: 'info',
  retorno: 'warn',
  inativo: undefined,
}
export const APPT_STATUS: Option<ApptStatus>[] = [
  { id: 'agendado', label: 'Agendado' },
  { id: 'confirmado', label: 'Confirmado' },
  { id: 'chegou', label: 'Chegou' },
  { id: 'atendimento', label: 'Em atendimento' },
  { id: 'concluido', label: 'Concluído' },
  { id: 'faltou', label: 'Faltou' },
  { id: 'remarcado', label: 'Remarcado' },
]
/** Situações em que o paciente compareceu (base da comissão). */
export const APPT_ATTENDED: ApptStatus[] = ['chegou', 'atendimento', 'concluido']
export const ATENDIMENTOS = ['ATEND. CLINICO', 'AVALIAÇÃO', 'RETORNO', 'URGÊNCIA']
export const TABELAS = ['PARTICULAR']

export const APPT_TONE: Record<ApptStatus, Tone | undefined> = {
  agendado: undefined,
  confirmado: 'info',
  chegou: 'warn',
  atendimento: 'acc',
  concluido: 'ok',
  faltou: 'crit',
  remarcado: undefined,
}
export const APPT_NEXT: Partial<Record<ApptStatus, { to: ApptStatus; label: string }>> = {
  agendado: { to: 'confirmado', label: 'Confirmar' },
  confirmado: { to: 'chegou', label: 'Chegou' },
  chegou: { to: 'atendimento', label: 'Iniciar' },
  atendimento: { to: 'concluido', label: 'Concluir' },
}
export const PRIORITIES: Option<Priority>[] = [
  { id: 'alta', label: 'Alta' },
  { id: 'media', label: 'Média' },
  { id: 'baixa', label: 'Baixa' },
]
export const PRIORITY_TONE: Record<Priority, Tone | undefined> = {
  alta: 'crit',
  media: 'warn',
  baixa: undefined,
}

export const labelOf = <T extends string>(list: Option<T>[], id: string | null | undefined) =>
  list.find((o) => o.id === id)?.label ?? id ?? ''

export interface Profile {
  id: string
  nome: string
  role: Role
  ativo: boolean
}
export interface Professional {
  id: string
  nome: string
  especialidade: string | null
  ativo: boolean
}
export interface Patient {
  id: string
  nome: string
  telefone: string | null
  email: string | null
  nascimento: string | null
  tratamento: string | null
  status: PatientStatus
  ultima_visita: string | null
  observacoes: string | null
  created_at: string
}
export interface Lead {
  id: string
  nome: string
  telefone: string | null
  origem: LeadSource
  interesse: string | null
  etapa: LeadStage
  proximo_contato: string | null
  motivo_perda: string | null
  observacoes: string | null
  patient_id: string | null
  created_at: string
}
export interface PersonRef {
  id: string
  nome: string
  telefone: string | null
}
export interface Appointment {
  id: string
  patient_id: string | null
  lead_id: string | null
  professional_id: string | null
  data: string
  hora: string
  duracao_min: number
  procedimento: string | null
  status: ApptStatus
  observacoes: string | null
  procedure_id: string | null
  valor: number | null
  categoria: string | null
  tabela: string
  atendimento: string
  created_at: string
  agendou: { id: string; nome: string; role: Role } | null
  patient: PersonRef | null
  lead: PersonRef | null
  professional: { id: string; nome: string; especialidade: string | null } | null
}
export interface Task {
  id: string
  titulo: string
  nota: string | null
  responsavel_role: Role
  prazo: string | null
  prioridade: Priority
  feita: boolean
  created_by: string | null
}
