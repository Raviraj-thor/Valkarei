import { useEffect, useState } from 'react'
import { request } from './api'
export type Person = { id: string; name: string; isActive: boolean }
export type Item = {
  id: string
  owner: Person
  account?: Item
  primaryContact?: Item
  convertedAccount?: Item
  convertedContact?: Item
  convertedOpportunity?: Item
  contacts?: Item[]
  opportunities?: Item[]
  [key: string]: unknown
}
export type Page = { items: Item[]; total: number }
export function display(r: Item) {
  return String(r.name || [r.firstName, r.lastName].filter(Boolean).join(' '))
}
export function useData<T>(url: string, version = 0) {
  const [state, set] = useState<{ key: string; data?: T; error?: string }>()
  const key = url + '#' + version
  useEffect(() => {
    let active = true
    if (url)
      request<T>(url)
        .then((data) => {
          if (active) set({ key, data })
        })
        .catch((e) => {
          if (active) set({ key, error: e.message })
        })
    return () => {
      active = false
    }
  }, [key, url])
  return state?.key === key ? state : { data: undefined, error: undefined }
}
