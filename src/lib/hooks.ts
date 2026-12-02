import { useCallback, useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import { cleanSearch } from './format'
import type { FinEntry } from './finance'
import type { AgendaBlock } from './agenda'
import type { Budget, ClinicalNote, Procedure, ToothRecord } from './clinical'
import type { CommissionRow, CommissionRule } from './commission'
import type { Appointment, Lead, Patient, Professional, Profile, Task } from './types'

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

/** Invalida as consultas de uma ou mais tabelas (e a dashboard). */
export function useRefresh() {
  const qc = useQueryClient()
  return useCallback(
    (...tables: string[]) => {
      tables.forEach((t) => qc.invalidateQueries({ queryKey: [t] }))
      qc.invalidateQueries({ queryKey: ['dash'] })
    },
    [qc],
  )
}

/** Atualiza as telas quando outra pessoa altera dados (Supabase Realtime). */
export function useRealtime() {
  const refresh = useRefresh()
  useEffect(() => {
    const ch = supabase.channel('crm-changes')
    for (const table of ['patients', 'leads', 'appointments', 'tasks', 'finance_entries', 'tooth_records', 'budgets', 'agenda_blocks']) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => refresh(...(table === 'finance_entries' ? ['finance'] : table === 'tooth_records' ? ['teeth'] : table === 'agenda_blocks' ? ['blocks'] : table === 'budgets' ? ['budgets', 'appointments'] : [table])))
    }
    ch.subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [refresh])
}

async function run<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const { data, error } = await q
  if (error) throw error
  return (data ?? []) as T
}

export function usePatients(search: string, status: string) {
  return useQuery({
    queryKey: ['patients', 'list', search, status],
    queryFn: () => {
      let q = supabase.from('patients').select('*').order('nome').limit(300)
      const s = cleanSearch(search)
      if (s) {
        const digits = s.replace(/\D/g, '')
        q = digits.length >= 3 ? q.or(`nome.ilike.*${s}*,telefone_digits.ilike.*${digits}*`) : q.ilike('nome', `%${s}%`)
      }
      if (status !== 'todos') q = q.eq('status', status)
      return run<Patient[]>(q)
    },
  })
}

export function useAllPatients(enabled = true) {
  return useQuery({
    queryKey: ['patients', 'all'],
    enabled,
    queryFn: () => run<Patient[]>(supabase.from('patients').select('*').limit(1000)),
  })
}

export function useLeads(enabled = true) {
  return useQuery({
    queryKey: ['leads', 'all'],
    enabled,
    queryFn: () => run<Lead[]>(supabase.from('leads').select('*').order('created_at', { ascending: false }).limit(1000)),
  })
}

const APPT_SELECT =
  '*, patient:patients(id,nome,telefone), lead:leads(id,nome,telefone), professional:professionals(id,nome,especialidade), agendou:profiles!created_by(id,nome,role)'

export function useAppointmentsDay(date: string) {
  return useQuery({
    queryKey: ['appointments', 'day', date],
    queryFn: () =>
      run<Appointment[]>(supabase.from('appointments').select(APPT_SELECT).eq('data', date).order('hora')),
  })
}

export function useAppointmentsRange(from: string, to: string) {
  return useQuery({
    queryKey: ['appointments', 'range', from, to],
    queryFn: () =>
      run<{ data: string; status: string }[]>(
        supabase.from('appointments').select('data,status').gte('data', from).lte('data', to),
      ),
  })
}

export function useTasks() {
  return useQuery({
    queryKey: ['tasks', 'all'],
    queryFn: () =>
      run<Task[]>(supabase.from('tasks').select('*').order('prazo', { ascending: true, nullsFirst: false }).limit(1000)),
  })
}

export function useProfessionals() {
  return useQuery({
    queryKey: ['professionals'],
    queryFn: () => run<Professional[]>(supabase.from('professionals').select('*').order('nome')),
  })
}

export function useProfiles() {
  return useQuery({
    queryKey: ['profiles'],
    queryFn: () => run<Profile[]>(supabase.from('profiles').select('id,nome,role,ativo').order('nome')),
  })
}

/** Lê uma view da dashboard (vw_dash_*). Só Dra. Raquel e Gerente recebem linhas. */
export function useDash<T>(view: string) {
  return useQuery({
    queryKey: ['dash', view],
    queryFn: () => run<T[]>(supabase.from(view).select('*')),
  })
}

/** Lançamentos financeiros de um intervalo de datas (só Dra. Raquel e Gerente recebem linhas). */
export function useFinance(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: ['finance', from, to],
    enabled,
    queryFn: () =>
      run<FinEntry[]>(
        supabase
          .from('finance_entries')
          .select('*, patient:patients(id,nome)')
          .gte('data', from)
          .lte('data', to)
          .order('data', { ascending: false })
          .limit(2000),
      ),
  })
}

export const usePatient = (id: string) =>
  useQuery({ queryKey: ['patients', id], queryFn: () => run<Patient[]>(supabase.from('patients').select('*').eq('id', id)).then((r) => r[0] ?? null) })

export const useProcedures = () =>
  useQuery({ queryKey: ['procedures'], queryFn: () => run<Procedure[]>(supabase.from('procedures').select('*').order('categoria').order('codigo').order('nome')) })

export const useTeeth = (patientId: string) =>
  useQuery({ queryKey: ['teeth', patientId], queryFn: () => run<ToothRecord[]>(supabase.from('tooth_records').select('*').eq('patient_id', patientId).order('created_at')) })

export const useNotes = (patientId: string, enabled: boolean) =>
  useQuery({
    queryKey: ['notes', patientId], enabled,
    queryFn: () => run<ClinicalNote[]>(supabase.from('clinical_notes').select('*, autor:profiles!created_by(nome)').eq('patient_id', patientId).order('data', { ascending: false }).order('created_at', { ascending: false })),
  })

export const useBudgets = (patientId: string) =>
  useQuery({
    queryKey: ['budgets', patientId],
    queryFn: () => run<Budget[]>(supabase.from('budgets').select('*, items:budget_items(*)').eq('patient_id', patientId).order('created_at', { ascending: false })),
  })

export const useWeekAppointments = (from: string, to: string) =>
  useQuery({
    queryKey: ['appointments', 'week', from, to],
    queryFn: () => run<Appointment[]>(supabase.from('appointments').select(APPT_SELECT).gte('data', from).lte('data', to).order('hora')),
  })

export const useBlocks = (from: string, to: string) =>
  useQuery({
    queryKey: ['blocks', from, to],
    queryFn: () => run<AgendaBlock[]>(supabase.from('agenda_blocks').select('*').gte('data', from).lte('data', to)),
  })

/** Só data/profissional/status — para os marcadores do calendário do mês. */
export const useMonthDots = (from: string, to: string) =>
  useQuery({
    queryKey: ['appointments', 'dots', from, to],
    queryFn: () => run<{ data: string; professional_id: string | null; status: string }[]>(supabase.from('appointments').select('data,professional_id,status').gte('data', from).lte('data', to)),
  })

/** Comissões do período (só Dra. Raquel e Gerente recebem linhas). A chave começa com "appointments" para atualizar junto com a agenda. */
export const useCommission = (from: string, to: string, enabled = true) =>
  useQuery({
    queryKey: ['appointments', 'commission', from, to],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('commission_report', { p_from: from, p_to: to })
      if (error) throw error
      return (data ?? []) as CommissionRow[]
    },
  })

export const useCommissionRules = (enabled = true) =>
  useQuery({
    queryKey: ['commission-rules'],
    enabled,
    queryFn: async () => {
      const [r, s] = await Promise.all([
        supabase.from('commission_rules').select('*'),
        supabase.from('commission_settings').select('janela_dias').limit(1),
      ])
      if (r.error) throw r.error
      if (s.error) throw s.error
      return { rules: (r.data ?? []) as CommissionRule[], janela: (s.data?.[0]?.janela_dias as number | undefined) ?? 30 }
    },
  })
