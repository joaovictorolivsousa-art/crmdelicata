import { LOWER, UPPER, statusColor, type Face, type ToothRecord } from '../lib/clinical'


function Tooth({ n, upper, recs, selected, selFace, onPick }: {
  n: number; upper: boolean; recs: ToothRecord[]; selected: boolean; selFace: Face | null; onPick: (n: number, f: Face | null) => void
}) {
  const q = Math.floor(n / 10)
  const mesialRight = q === 1 || q === 4 // dentes do lado direito do paciente: mesial aponta para o centro
  const faces: { f: Face; el: 'poly' | 'rect'; pts: string }[] = [
    { f: upper ? 'V' : 'L', el: 'poly', pts: '0,0 40,0 28,12 12,12' },
    { f: upper ? 'L' : 'V', el: 'poly', pts: '0,40 40,40 28,28 12,28' },
    { f: mesialRight ? 'D' : 'M', el: 'poly', pts: '0,0 12,12 12,28 0,40' },
    { f: mesialRight ? 'M' : 'D', el: 'poly', pts: '40,0 28,12 28,28 40,40' },
    { f: 'O', el: 'rect', pts: '' },
  ]
  const last = (f: Face | null) => [...recs].reverse().find((r) => r.face === f)
  const whole = last(null)
  const absent = recs.some((r) => !r.face && (r.condicao === 'Ausente' || (r.condicao === 'Extração indicada' && r.status === 'realizado')))
  return (
    <div className={`tooth${selected ? ' sel' : ''}`}>
      {!upper && <span className="tn">{n}</span>}
      <svg viewBox="-2 -2 44 44" width="40" height="40" role="group" aria-label={`Dente ${n}`}>
        {faces.map(({ f, el, pts }) => {
          const r = last(f)
          const props = {
            fill: r ? statusColor(r.status) : 'var(--surface)', stroke: selected && selFace === f ? 'var(--accent)' : 'var(--muted)',
            strokeWidth: selected && selFace === f ? 2.5 : 1, className: 'face', onClick: () => onPick(n, f),
          }
          return el === 'rect' ? <rect key={f} x="12" y="12" width="16" height="16" {...props} /> : <polygon key={f} points={pts} {...props} />
        })}
        {whole && <rect x="-1" y="-1" width="42" height="42" fill="none" stroke={statusColor(whole.status)} strokeWidth="2.5" rx="4" pointerEvents="none" />}
        {absent && <path d="M2 2L38 38M38 2L2 38" stroke="var(--crit)" strokeWidth="3" pointerEvents="none" />}
      </svg>
      {upper && <span className="tn">{n}</span>}
    </div>
  )
}

export default function Odontogram({ records, sel, onPick }: {
  records: ToothRecord[]; sel: { dente: number; face: Face | null } | null; onPick: (n: number, f: Face | null) => void
}) {
  const row = (list: number[], upper: boolean) => (
    <div className="arch">
      {list.map((n, i) => (
        <div key={n} style={{ display: 'contents' }}>
          {i === 8 && <span className="mid" />}
          <Tooth n={n} upper={upper} recs={records.filter((r) => r.dente === n)} selected={sel?.dente === n} selFace={sel?.dente === n ? sel.face : null} onPick={onPick} />
        </div>
      ))}
    </div>
  )
  return (
    <div className="odonto" aria-label="Odontograma">
      {row(UPPER, true)}
      {row(LOWER, false)}
    </div>
  )
}
