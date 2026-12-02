/** Converte erros do Supabase/Postgres em mensagens para a equipe. */
export function errMsg(e: unknown): string {
  const err = e as { code?: string; message?: string } | null
  switch (err?.code) {
    case '23P01':
      return 'Já existe um atendimento neste horário para este profissional.'
    case '42501':
      return 'Você não tem permissão para esta ação.'
    case '23503':
      return 'Não é possível excluir: existem registros ligados a este item.'
    case '23514':
      return 'Algum campo está com valor inválido. Confira os dados.'
  }
  return err?.message || 'Algo deu errado. Tente de novo.'
}
