import { Navigate, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth, useMe } from './auth/AuthProvider'
import { configured } from './lib/supabase'
import { canAccess, isManager, type Module } from './lib/permissions'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Home from './pages/Home'
import Leads from './pages/Leads'
import Patients from './pages/Patients'
import Agenda from './pages/Agenda'
import Tasks from './pages/Tasks'
import PatientChart from './pages/PatientChart'
import Procedures from './pages/Procedures'
import Finance from './pages/Finance'
import Team from './pages/Team'
import Commissions from './pages/Commissions'

function Guard({ mod, children }: { mod: Module; children: ReactNode }) {
  const me = useMe()
  return canAccess(me.role, mod) ? <>{children}</> : <Navigate to="/" replace />
}

function Start() {
  const me = useMe()
  return isManager(me.role) ? <Dashboard /> : <Home />
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="center">
      <div className="mono" aria-hidden="true">D</div>
      <h1>{title}</h1>
      {children}
    </div>
  )
}

export default function App() {
  const { session, profile, loading, blocked, signOut } = useAuth()

  if (!configured) {
    return (
      <Message title="Configuração pendente">
        <p className="muted">
          Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no arquivo .env (veja .env.example) e reinicie o app.
        </p>
      </Message>
    )
  }
  if (loading) return <Message title="Carregando…">{null}</Message>
  if (!session) return <Login />
  if (blocked) {
    return (
      <Message title="Acesso permitido apenas na clínica">
        <p className="muted">
          Este login só funciona conectado à internet da clínica. Se você está na clínica e vê esta mensagem, avise a
          Gerente ou a Dra. Raquel para conferir o IP liberado.
        </p>
        <button className="btn" onClick={signOut}>Sair</button>
      </Message>
    )
  }
  if (!profile) {
    return (
      <Message title="Acesso ainda não liberado">
        <p className="muted">
          Seu login existe, mas ainda não tem um perfil ativo na clínica. Peça à Gerente ou à Dra. Raquel para liberar.
        </p>
        <button className="btn" onClick={signOut}>Sair</button>
      </Message>
    )
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Start />} />
        <Route path="leads" element={<Guard mod="leads"><Leads /></Guard>} />
        <Route path="pacientes" element={<Guard mod="pacientes"><Patients /></Guard>} />
        <Route path="pacientes/:id" element={<Guard mod="pacientes"><PatientChart /></Guard>} />
        <Route path="procedimentos" element={<Guard mod="financeiro"><Procedures /></Guard>} />
        <Route path="agenda" element={<Guard mod="agenda"><Agenda /></Guard>} />
        <Route path="tarefas" element={<Guard mod="tarefas"><Tasks /></Guard>} />
        <Route path="financeiro" element={<Guard mod="financeiro"><Finance /></Guard>} />
        <Route path="comissoes" element={<Guard mod="comissoes"><Commissions /></Guard>} />
        <Route path="equipe" element={<Guard mod="equipe"><Team /></Guard>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
