import type { Option, Tone } from './types'

export type FinTipo = 'receita' | 'despesa'
export type FinStatus = 'pago' | 'pendente'

export interface FinEntry {
  id: string
  tipo: FinTipo
  descricao: string
  categoria: string
  valor: number | string
  data: string
  status: FinStatus
  pago_em: string | null
  forma_pagamento: string | null
  patient_id: string | null
  observacoes: string | null
  patient: { id: string; nome: string } | null
}

export const FIN_TIPOS: Option<FinTipo>[] = [
  { id: 'receita', label: 'Receita' },
  { id: 'despesa', label: 'Despesa' },
]
export const FIN_STATUS: Option<FinStatus>[] = [
  { id: 'pago', label: 'Pago' },
  { id: 'pendente', label: 'Pendente' },
]
export const FIN_STATUS_TONE: Record<FinStatus, Tone> = { pago: 'ok', pendente: 'warn' }

export const CAT_RECEITA = ['Consulta / avaliação', 'Procedimento', 'Ortodontia', 'Implante', 'Clareamento', 'Lentes de contato', 'Convênio', 'Outras receitas']
export const CAT_DESPESA = ['Aluguel', 'Salários e encargos', 'Materiais odontológicos', 'Laboratório protético', 'Marketing', 'Impostos e taxas', 'Água, luz e internet', 'Equipamentos e manutenção', 'Outras despesas']
export const FORMAS = ['Pix', 'Cartão de crédito', 'Cartão de débito', 'Dinheiro', 'Boleto', 'Transferência', 'Convênio']

export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const monthKey = (s: string) => s.slice(0, 7)
export const monthLabel = (k: string) =>
  new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, 1)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
export const shiftMonth = (k: string, n: number) => {
  const d = new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}
/** Converte "1.234,56" ou "1234.56" em número. */
export const parseMoney = (s: string) => {
  const t = s.trim()
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t)
  return Number.isFinite(n) ? n : NaN
}
