import type { Result, Widget, Board } from './analyticsModel'
const palette = [
  '#087f5b',
  '#3b87a0',
  '#7a54cf',
  '#d78420',
  '#cb5078',
  '#418ba8',
  '#68718e',
]
const color = (i: number) => palette[i % palette.length]
const fmt = (n: number | null) =>
  n === null ? '—' : n.toLocaleString(undefined, { maximumFractionDigits: 4 })
export function Plot({
  result: r,
  type,
  legend = true,
}: {
  result: Result
  type: string
  legend?: boolean
}) {
  const p = r.points
  if (!p.length) return <p>No chart data.</p>
  const labels = [...new Set(p.map((x) => x.label))],
    series = [...new Set(p.map((x) => x.series))]
  const pie = ['Pie', 'Donut'].includes(type),
    max = Math.max(0, ...p.map((x) => x.value)),
    min = Math.min(0, ...p.map((x) => x.value))
  const y = (n: number) => 20 + ((max - n) * 158) / (max - min || 1),
    dx = 510 / labels.length
  const names = p.map((x) => [x.label, x.series].filter(Boolean).join(' · '))
  const sum = p.reduce((a, b) => a + b.value, 0)
  if (pie && (min < 0 || sum === 0))
    return <p>Choose a bar chart for negative or all-zero values.</p>
  let offset = 0
  return (
    <figure className="ra-plot">
      <svg
        viewBox="0 0 600 225"
        role="img"
        aria-label={type + ' chart of ' + r.metric}
      >
        {pie ? (
          p.map((v, i) => {
            const size = (v.value / sum) * 100,
              start = offset
            offset += size
            return (
              <circle
                key={i}
                cx="300"
                cy="111"
                r={type === 'Pie' ? 52 : 79}
                pathLength="100"
                transform="rotate(-90 300 111)"
                fill="none"
                stroke={color(i)}
                strokeWidth={type === 'Pie' ? 104 : 46}
                strokeDasharray={size + ' ' + (100 - size)}
                strokeDashoffset={-start}
              >
                <title>
                  {names[i]} · {fmt(v.value)}
                </title>
              </circle>
            )
          })
        ) : type === 'Funnel' ? (
          p.map((v, i) => {
            const width = (Math.abs(v.value) / (Math.max(max, -min) || 1)) * 510
            return (
              <rect
                key={i}
                x={300 - width / 2}
                y={(i * 218) / p.length}
                height={210 / p.length}
                width={width}
                fill={color(i)}
              >
                <title>
                  {names[i]} · {fmt(v.value)}
                </title>
              </rect>
            )
          })
        ) : (
          <>
            {[0, 0.5, 1].map((a) => (
              <g key={a}>
                <path d={'M70 ' + (20 + a * 158) + 'h510'} stroke="#e4dbc8" />
                <text x="64" y={24 + a * 158} textAnchor="end">
                  {Intl.NumberFormat(undefined, { notation: 'compact' }).format(
                    max - a * (max - min),
                  )}
                </text>
              </g>
            ))}
            <path d={'M70 ' + y(0) + 'h510'} stroke="#a89b83" />
            {labels.map(
              (l, i) =>
                i % Math.ceil(labels.length / 6) === 0 && (
                  <text
                    key={l}
                    textAnchor="middle"
                    x={70 + (i + 0.5) * dx}
                    y="201"
                  >
                    {l.slice(0, 12)}
                  </text>
                ),
            )}
            {series.map((s, i) => {
              const values = p
                .filter((v) => v.series === s)
                .map((v) => ({
                  ...v,
                  x: 70 + (labels.indexOf(v.label) + 0.5) * dx,
                  y: y(v.value),
                }))
              const path = values.map((v) => v.x + ',' + v.y).join(' ')
              return (
                <g key={s} fill={color(i)}>
                  {type === 'Area' && (
                    <polygon
                      opacity=".17"
                      points={
                        values[0].x +
                        ',' +
                        y(0) +
                        ' ' +
                        path +
                        ' ' +
                        values.at(-1)!.x +
                        ',' +
                        y(0)
                      }
                    />
                  )}
                  {type !== 'Bar' && (
                    <polyline
                      fill="none"
                      stroke={color(i)}
                      strokeWidth="3"
                      points={path}
                    />
                  )}
                  {values.map((v) => {
                    const tip = (
                      <title>
                        {v.label} {s} · {fmt(v.value)}
                      </title>
                    )
                    return type === 'Bar' ? (
                      <rect
                        key={v.label}
                        x={v.x - dx * 0.4 + (i * dx * 0.8) / series.length}
                        y={Math.min(y(0), v.y)}
                        height={Math.abs(v.y - y(0))}
                        width={(dx * 0.75) / series.length}
                        rx="2"
                      >
                        {tip}
                      </rect>
                    ) : (
                      <circle key={v.label} cx={v.x} cy={v.y} r="4">
                        {tip}
                      </circle>
                    )
                  })}
                </g>
              )
            })}
          </>
        )}
      </svg>
      {legend && (
        <figcaption>
          {(pie || type === 'Funnel' ? names : series).map((v, i) => (
            <span key={i} style={{ color: color(i) }}>
              ● {v || r.metric}
              {(pie || type === 'Funnel') && ' ' + fmt(p[i].value)}
            </span>
          ))}
        </figcaption>
      )}
      {r.truncated && <small>First 100 chart points</small>}
    </figure>
  )
}
export function Grid({ result: r }: { result: Result }) {
  return (
    <div className="ra-scroll">
      <table>
        <thead>
          <tr>
            {r.headers.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td key={j}>{v === '' ? '—' : v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!r.length && <p>No records match these filters.</p>}
    </div>
  )
}
function WidgetView({
  widget: w,
  result: r,
}: {
  widget: Widget
  result: Result
}) {
  if (w.type === 'Report Table' || w.type === 'Recent Records')
    return <Grid result={r} />
  if (
    [
      'KPI',
      'Metric Summary',
      'Pipeline Summary',
      'Lead Conversion Summary',
      'Record Count',
    ].includes(w.type)
  )
    return (
      <>
        <div className="ra-number">
          {fmt(w.type === 'Record Count' ? r.count : r.total)}
        </div>
        <small>
          {w.type === 'Record Count' ? 'Records' : r.metric}{' '}
          {w.type === 'Metric Summary' && ' · ' + r.count + ' records'}
        </small>
      </>
    )
  return <Plot result={r} type={w.type} />
}
export function BoardView({
  board,
  results,
}: {
  board: Board
  results: Result[]
}) {
  return (
    <div className="ra-grid">
      {board.widgets.map((w, i) => (
        <article key={i} style={{ gridColumn: 'span ' + w.width }}>
          <h3>{w.title}</h3>
          {results[i] && <WidgetView widget={w} result={results[i]} />}
        </article>
      ))}
    </div>
  )
}
