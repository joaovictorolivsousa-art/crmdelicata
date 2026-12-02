import { useEffect, useState } from 'react'

const KEY = 'delicata:splash-seen'
const HOLD_MS = 3300 // revelação (1,55 s) + brilho (1,05 s) + respiro
const REDUCED_HOLD_MS = 900
const FADE_MS = 450

function alreadySeen() {
  try {
    return sessionStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Animação de abertura da marca: aparece uma vez por sessão, por cima do app (que carrega por baixo). */
export default function SplashScreen() {
  const [phase, setPhase] = useState<'show' | 'leave' | 'done'>(() => (alreadySeen() ? 'done' : 'show'))

  useEffect(() => {
    if (phase === 'done') return
    try {
      sessionStorage.setItem(KEY, '1')
    } catch {
      /* sem storage: apenas toca de novo no próximo carregamento */
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const t1 = window.setTimeout(() => setPhase('leave'), reduced ? REDUCED_HOLD_MS : HOLD_MS)
    return () => window.clearTimeout(t1)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (phase !== 'leave') return
    const t = window.setTimeout(() => setPhase('done'), FADE_MS)
    return () => window.clearTimeout(t)
  }, [phase])

  if (phase === 'done') return null

  const skip = () => setPhase((p) => (p === 'show' ? 'leave' : p))

  return (
    <div
      className={`splash${phase === 'leave' ? ' splash-leave' : ''}`}
      role="img"
      aria-label="Delicata Odontologia"
      onClick={skip}
      onKeyDown={skip}
    >
      <div className="splash-hero">
        <div className="splash-brand">
          <img src="/logo-splash.webp" alt="" fetchPriority="high" draggable={false} />
        </div>
      </div>
    </div>
  )
}
