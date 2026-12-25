export async function request<T>(
  path: string,
  body?: object,
  method = body ? 'POST' : 'GET',
): Promise<T> {
  const res = await fetch('/api/' + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Valkarei': '1' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
  })
  if (res.status === 401) window.dispatchEvent(new Event('signedout'))
  if (!res.ok)
    throw Error(
      (await res.json().catch(() => null))?.error ||
        'Service unavailable. Try again.',
    )
  return res.status === 204 ? (undefined as T) : res.json()
}
