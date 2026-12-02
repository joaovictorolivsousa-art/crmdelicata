import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { Profile } from '../lib/types'

interface AuthState {
  session: Session | null
  profile: Profile | null
  loading: boolean
  /** true quando a restrição por IP está ligada e este acesso não está na rede da clínica */
  blocked: boolean
  signIn: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('AuthProvider ausente')
  return c
}

/** Perfil do usuário logado. Use apenas dentro da área autenticada. */
export function useMe(): Profile {
  const { profile } = useAuth()
  if (!profile) throw new Error('Usuário sem perfil')
  return profile
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [booted, setBooted] = useState(false)
  const [profileFor, setProfileFor] = useState<string | null>(null) // uid cujo perfil já foi consultado
  const [blocked, setBlocked] = useState<boolean | null>(null) // null = ainda verificando

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setBooted(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  const uid = session?.user.id
  useEffect(() => {
    if (!uid) {
      setBlocked(null)
      return
    }
    let off = false
    // Se o script delicata_acesso_ip.sql ainda não foi rodado, a chamada falha e ninguém é bloqueado.
    const check = () =>
      supabase.rpc('access_status').then(({ data, error }) => {
        if (off) return
        const row = Array.isArray(data) ? data[0] : data
        setBlocked(!error && Boolean(row?.bloqueado))
      })
    check()
    const onVisible = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      off = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [uid])
  useEffect(() => {
    if (!uid) {
      setProfile(null)
      setProfileFor(null)
      return
    }
    let off = false
    supabase
      .from('profiles')
      .select('id,nome,role,ativo')
      .eq('id', uid)
      .maybeSingle()
      .then(({ data }) => {
        if (off) return
        const p = data as Profile | null
        setProfile(p && p.ativo ? p : null)
        setProfileFor(uid)
      })
    return () => {
      off = true
    }
  }, [uid])

  const value = useMemo<AuthState>(
    () => ({
      session,
      profile,
      loading: !booted || (Boolean(uid) && (profileFor !== uid || blocked === null)),
      blocked: Boolean(blocked),
      signIn: async (email, password) => {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        return error ? 'E-mail ou senha incorretos.' : null
      },
      signOut: async () => {
        await supabase.auth.signOut()
      },
    }),
    [session, profile, booted, profileFor, uid, blocked],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
