import { invoke } from '@tauri-apps/api/core'
import type { Request, Response } from './types'

// Both transports report failure differently (the dev bridge sends JSON `{error}`, Tauri rejects
// with the serialized `EngineError`), so every reply passes one minimal shape check and one `Error`.
function isViewEnvelope(body: unknown): body is Response {
  return (
    typeof body === 'object' &&
    body !== null &&
    'view' in body &&
    typeof body.view === 'object' &&
    body.view !== null
  )
}

function unwrap(body: unknown): Response {
  if (typeof body === 'object' && body !== null && 'error' in body) {
    throw new Error(String(body.error))
  }
  if (!isViewEnvelope(body)) throw new Error('engine bridge returned an unexpected reply')
  return body
}

// Browser preview (dev server only): the Vite plugin pipes this to the Rust devbridge.
async function askDevBridge(req: Request): Promise<Response> {
  const response = await fetch('/__engine', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(req),
  })
  if (!response.ok) throw new Error(`engine bridge ${response.status}`)
  return unwrap(await response.json())
}

/** The one IPC entry point: Tauri `invoke` on device, dev bridge in the browser. */
export function engineRequest(req: Request): Promise<Response> {
  if (import.meta.env.DEV) return askDevBridge(req)
  return invoke<unknown>('engine_request', { req })
    .then(unwrap)
    .catch((reason: unknown) => {
      throw new Error(reason instanceof Error ? reason.message : String(reason))
    })
}
