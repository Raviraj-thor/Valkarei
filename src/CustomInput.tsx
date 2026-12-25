import { isNumeric, choice, type Value, type Kind } from './customTypes'
export function readValue(form: FormData, key: string, kind: Kind): Value {
  const value = String(form.get(key) ?? '')
  if (kind === 'Checkbox') return form.has(key)
  if (kind === 'Multi-Select Picklist') return form.getAll(key).map(String)
  if (!value) return null
  if (kind === 'DateTime') return new Date(value).toISOString()
  return isNumeric(kind) ? Number(value) : value
}
export function CustomInput({
  name,
  kind,
  options,
  initial,
  required = false,
}: {
  name: string
  kind: Kind
  options: string[]
  initial?: Value
  required?: boolean
}) {
  if (kind === 'Auto Number')
    return <small className="block">Assigned automatically when saved</small>
  if (kind === 'Checkbox')
    return (
      <input type="checkbox" name={name} defaultChecked={initial === true} />
    )
  let value = String(initial ?? '')
  if (choice(kind)) {
    const multi = kind === 'Multi-Select Picklist'
    return (
      <select
        name={name}
        required={required}
        multiple={multi}
        defaultValue={multi ? (Array.isArray(initial) ? initial : []) : value}
      >
        {!multi && <option value="">Select…</option>}
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    )
  }
  if (kind.endsWith('Area'))
    return (
      <textarea
        name={name}
        rows={kind === 'Text Area' ? 3 : 6}
        maxLength={kind === 'Text Area' ? 2000 : 32000}
        required={required}
        defaultValue={value}
      />
    )
  if (kind === 'DateTime' && value) {
    const d = new Date(value)
    value = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 19)
  }
  const type = isNumeric(kind)
    ? 'number'
    : kind === 'Phone'
      ? 'tel'
      : kind === 'DateTime'
        ? 'datetime-local'
        : kind === 'Text'
          ? 'text'
          : kind.toLowerCase()
  return (
    <input
      name={name}
      type={type}
      defaultValue={value}
      required={required}
      step={
        kind === 'Currency'
          ? '0.01'
          : kind === 'Number' || kind === 'DateTime'
            ? 1
            : 'any'
      }
      min={kind === 'Percent' ? 0 : undefined}
      max={kind === 'Percent' ? 100 : undefined}
      maxLength={kind === 'Text' ? 255 : undefined}
    />
  )
}
