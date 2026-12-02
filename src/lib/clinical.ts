import type { Tone } from './types'

export type ToothStatus = 'existente' | 'planejado' | 'realizado'
export type Face = 'V' | 'L' | 'M' | 'D' | 'O'
export type BudgetStatus = 'rascunho' | 'aprovado' | 'recusado'

export interface Procedure { id: string; codigo?: string | null; nome: string; categoria: string; valor: number | string; ativo: boolean }
export interface ToothRecord {
  id: string; patient_id: string; dente: number; face: Face | null; condicao: string
  status: ToothStatus; procedure_id: string | null; observacoes: string | null; created_at: string
}
export interface ClinicalNote { id: string; patient_id: string; data: string; texto: string; autor: { nome: string } | null }
export interface BudgetItem { id?: string; procedure_id: string | null; descricao: string; dente: string | null; qtd: number; valor: number | string }
export interface Budget {
  id: string; patient_id: string; status: BudgetStatus; desconto: number | string; parcelas: number
  primeira_parcela: string; forma_pagamento: string | null; observacoes: string | null; created_at: string
  items: BudgetItem[]
}

export const UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28]
export const LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38]
export const FACES: { id: Face; label: string }[] = [
  { id: 'V', label: 'Vestibular' }, { id: 'L', label: 'Lingual/Palatina' }, { id: 'M', label: 'Mesial' },
  { id: 'D', label: 'Distal' }, { id: 'O', label: 'Oclusal/Incisal' },
]
export const CONDICOES = ['Cárie', 'Restauração', 'Tratamento de canal', 'Coroa', 'Implante', 'Faceta', 'Selante', 'Fratura', 'Mobilidade', 'Extração indicada', 'Ausente', 'Outro']
export const TOOTH_STATUS: { id: ToothStatus; label: string; color: string }[] = [
  { id: 'existente', label: 'Existente', color: '#7b5ab5' },
  { id: 'planejado', label: 'Planejado', color: '#2f5d8a' },
  { id: 'realizado', label: 'Realizado', color: '#2e7d5b' },
]
export const statusColor = (s: ToothStatus) => TOOTH_STATUS.find((x) => x.id === s)!.color
export const BUDGET_TONE: Record<BudgetStatus, Tone> = { rascunho: 'warn', aprovado: 'ok', recusado: 'crit' }
export const BUDGET_LABEL: Record<BudgetStatus, string> = { rascunho: 'Rascunho', aprovado: 'Aprovado', recusado: 'Recusado' }

export const budgetTotal = (b: Pick<Budget, 'items' | 'desconto'>) =>
  Math.max(0, b.items.reduce((s, i) => s + Number(i.qtd) * Number(i.valor), 0) - Number(b.desconto))
