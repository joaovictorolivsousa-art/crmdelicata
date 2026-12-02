export interface CommissionRule { profile_id: string; pct_compareceu: number; pct_fechou: number; ativo: boolean }

export interface CommissionRow {
  appointment_id: string
  data: string
  hora: string
  paciente: string
  procedimento: string | null
  status: string
  agendou_id: string | null
  agendou_nome: string | null
  valor: number
  compareceu: boolean
  valor_fechado: number
  pct_compareceu: number
  pct_fechou: number
  comissao_compareceu: number
  comissao_fechou: number
  comissao_total: number
}
