import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const configured = Boolean(url && key)

// A sessão fica no sessionStorage: sobrevive a recarregar a página, mas some quando a aba (ou o navegador) é fechada.
// Sessões antigas guardadas no localStorage (comportamento anterior) são apagadas para ninguém continuar logado.
try {
  for (const k of Object.keys(localStorage)) {
    if (/^sb-.+-auth-token(-code-verifier|-user)?$/.test(k)) localStorage.removeItem(k)
  }
} catch {
  /* navegador sem acesso ao localStorage: nada a limpar */
}

// Com variáveis ausentes o app mostra uma tela de configuração em vez de quebrar.
export const supabase = createClient(url || 'https://placeholder.supabase.co', key || 'placeholder-key', {
  auth: { storage: window.sessionStorage, persistSession: true, autoRefreshToken: true },
})
