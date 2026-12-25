import type { ReactNode } from 'react'
import type { Section, Placement } from './layoutTypes'
import { useData } from './recordData'
import './layouts.css'
export function useLayout(key: string, revision = 0) {
  return useData<{ sections: Section[] | null }>(
    'layouts/effective/' + key,
    revision,
  )
}
export type Applied = Section[] | null
export function LayoutGrid({
  sections,
  render,
}: {
  sections: Section[]
  render: (f: Placement) => ReactNode
}) {
  return (
    <>
      {sections.map((s, i) => (
        <div className="layout-group" key={i}>
          <h3>{s.title}</h3>
          <div className="layout-grid" data-columns={s.columns}>
            {s.fields
              .filter((f) => f.visible)
              .map((f) => (
                <div key={f.key} data-column={f.column}>
                  {render(f)}
                </div>
              ))}
          </div>
        </div>
      ))}
    </>
  )
}
export function arranged(
  sections: Applied,
  keys: string[],
  render: (k: string, f?: Placement) => ReactNode,
) {
  return sections ? (
    <LayoutGrid sections={sections} render={(f) => render(f.key, f)} />
  ) : (
    keys.map((k) => render(k))
  )
}
