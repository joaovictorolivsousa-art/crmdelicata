import type { Role } from './types'

export type Module = 'inicio' | 'leads' | 'pacientes' | 'agenda' | 'tarefas' | 'financeiro' | 'equipe' | 'comissoes'

/** Espelha as regras de RLS do banco. A segurança de verdade está no banco. */
export const MODULES: Record<Role, Module[]> = {
  crc: ['inicio', 'leads', 'pacientes', 'agenda', 'tarefas'],
  recepcao: ['inicio', 'pacientes', 'agenda', 'tarefas'],
  gerente: ['inicio', 'leads', 'pacientes', 'agenda', 'tarefas', 'financeiro', 'comissoes', 'equipe'],
  dona: ['inicio', 'leads', 'pacientes', 'agenda', 'tarefas', 'financeiro', 'comissoes', 'equipe'],
}

export const canAccess = (role: Role, mod: Module) => MODULES[role].includes(mod)
export const isManager = (role: Role) => role === 'gerente' || role === 'dona'
