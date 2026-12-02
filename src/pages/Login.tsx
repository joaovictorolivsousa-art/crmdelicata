import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'

export default function Login() {
  const { signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const msg = await signIn(email, password)
    if (msg) setError(msg)
    setBusy(false)
  }

  return (
    <div className="login">
      <section className="brand">
        <span className="logo-mark login-logo">
          <img src="/logo.png" alt="Delicata Odontologia" />
        </span>
        <p>Relacionamento, agenda e acompanhamento de pacientes em um só lugar.</p>
      </section>
      <form className="loginform" onSubmit={submit}>
        <h2>Entrar</h2>
        <label className="f">
          E-mail
          <input
            className="in"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="f">
          Senha
          <input
            className="in"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <p className="err" role="alert">{error}</p>
        <div>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? 'Entrando…' : 'Entrar'}
          </button>
        </div>
      </form>
    </div>
  )
}
