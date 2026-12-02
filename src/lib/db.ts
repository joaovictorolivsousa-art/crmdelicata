import { supabase } from './supabase'

const noPermission = { code: '42501', message: 'Sem permissão para alterar este registro.' }

export async function insertRow(table: string, row: Record<string, unknown>) {
  const { error } = await supabase.from(table).insert(row)
  if (error) throw error
}

export async function updateRow(table: string, id: string, row: Record<string, unknown>) {
  const { data, error } = await supabase.from(table).update(row).eq('id', id).select('id')
  if (error) throw error
  // O RLS não gera erro quando bloqueia um update: simplesmente nenhuma linha é alterada.
  if (!data || data.length === 0) throw noPermission
}

export async function deleteRow(table: string, id: string) {
  const { data, error } = await supabase.from(table).delete().eq('id', id).select('id')
  if (error) throw error
  if (!data || data.length === 0) throw noPermission
}

export const saveRow = (table: string, id: string | undefined, row: Record<string, unknown>) =>
  id ? updateRow(table, id, row) : insertRow(table, row)
