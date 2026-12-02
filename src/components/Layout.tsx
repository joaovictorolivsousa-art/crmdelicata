import { NavLink, Outlet } from 'react-router-dom'
import { useAuth, useMe } from '../auth/AuthProvider'
import { canAccess, isManager, type Module } from '../lib/permissions'
import { roleLabel } from '../lib/types'
import { useRealtime } from '../lib/hooks'
import { Icon } from './ui'

export default function Layout() {
  const me = useMe()
  const { signOut } = useAuth()
  useRealtime()

  const items: { to: string; label: string; mod: Module }[] = [
    { to: '/', label: isManager(me.role) ? 'Dashboard' : 'Início', mod: 'inicio' },
    { to: '/leads', label: 'Funil de leads', mod: 'leads' },
    { to: '/pacientes', label: 'Pacientes', mod: 'pacientes' },
    { to: '/agenda', label: 'Agenda', mod: 'agenda' },
    { to: '/tarefas', label: 'Tarefas', mod: 'tarefas' },
    { to: '/financeiro', label: 'Financeiro', mod: 'financeiro' },
    { to: '/procedimentos', label: 'Procedimentos', mod: 'financeiro' },
    { to: '/comissoes', label: 'Comissões', mod: 'comissoes' },
    { to: '/equipe', label: 'Equipe', mod: 'equipe' },
  ]

  return (
    <div className="shell">
      <aside className="side">
        <div className="logo">
          <span className="logo-mark side-logo">
            <img src="/logo.png" alt="Delicata Odontologia" />
          </span>
        </div>
        <nav className="nav" aria-label="Seções">
          {items
            .filter((i) => canAccess(me.role, i.mod))
            .map((i) => (
              <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
                <Icon name={i.mod} />
                {i.label}
              </NavLink>
            ))}
        </nav>
        <div className="me">
          <div>
            <b>{me.nome}</b>
            <br />
            <span className="muted">{roleLabel(me.role)}</span>
          </div>
          <div>
            <button className="btn btn-sm" onClick={signOut}>Sair</button>
          </div>
        </div>
      </aside>
      <main id="main">
        <Outlet />
      </main>
    </div>
  )
}
