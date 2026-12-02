/** Gráficos simples em CSS: seguem o tema claro/escuro sem bibliotecas. */

export function HBars({ rows }: { rows: { label: string; value: number; muted?: boolean }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <div className="bars">
      {rows.map((r) => (
        <div key={r.label} className={`bar${r.muted ? ' lost' : ''}`}>
          <span>{r.label}</span>
          <i>
            <u style={{ width: `${(r.value / max) * 100}%` }} />
          </i>
          <b className="num">{r.value}</b>
        </div>
      ))}
    </div>
  )
}

export interface ColumnPart {
  value: number
  cls: 'p-ok' | 'p-crit' | 'p-info' | 'p-warn' | 'p-muted' | 'p-acc'
}
export interface Column {
  key: string
  label: string
  sub?: string
  parts: ColumnPart[]
}

export function Columns({ cols, legend }: { cols: Column[]; legend: { cls: ColumnPart['cls']; label: string }[] }) {
  const total = (c: Column) => c.parts.reduce((s, p) => s + p.value, 0)
  const max = Math.max(1, ...cols.map(total))
  return (
    <div>
      <div className="cols">
        {cols.map((c) => (
          <div className="col-c" key={c.key}>
            <div className="plot">
              <div className="bar-wrap" style={{ height: `${(total(c) / max) * 100}%` }}>
                <b className="num">{total(c)}</b>
                <div className="stack">
                  {c.parts
                    .filter((p) => p.value > 0)
                    .map((p, i) => (
                      <i key={i} className={p.cls} style={{ flex: p.value }} />
                    ))}
                </div>
              </div>
            </div>
            <span>{c.label}</span>
            {c.sub && <small>{c.sub}</small>}
          </div>
        ))}
      </div>
      <div className="legend">
        {legend.map((l) => (
          <span key={l.label}>
            <i className={l.cls} />
            {l.label}
          </span>
        ))}
      </div>
    </div>
  )
}
