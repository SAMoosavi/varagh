import { invoke } from '@tauri-apps/api/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { engineRequest } from '../ipc/client'
import { SAMPLE_RESPONSE } from './sample'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))

const view = SAMPLE_RESPONSE

const reply = (status: number, body: unknown) => ({
  ok: status < 400,
  status,
  json: async () => body,
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.mocked(invoke).mockReset()
})

describe('engineRequest over the dev bridge', () => {
  it('returns the view envelope', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(200, view)))
    await expect(engineRequest({ type: 'view' })).resolves.toEqual(view)
  })

  it('rejects an error envelope with its message', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(200, { error: 'no_match' })))
    await expect(engineRequest({ type: 'view' })).rejects.toThrow(new Error('no_match'))
  })

  it('rejects a reply that is not a view envelope or an error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(200, { view: 'nope' })))
    await expect(engineRequest({ type: 'view' })).rejects.toThrow(
      new Error('engine bridge returned an unexpected reply'),
    )
  })

  it('rejects a non-ok reply instead of parsing its body', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(405, null)))
    await expect(engineRequest({ type: 'view' })).rejects.toThrow(new Error('engine bridge 405'))
  })
})

describe('engineRequest through tauri invoke', () => {
  it('rejects a serialized EngineError as an Error with the same message', async () => {
    vi.stubEnv('DEV', false)
    vi.mocked(invoke).mockRejectedValueOnce('no_match')
    await expect(engineRequest({ type: 'view' })).rejects.toThrow(new Error('no_match'))
  })

  it('resolves the returned view envelope', async () => {
    vi.stubEnv('DEV', false)
    vi.mocked(invoke).mockResolvedValueOnce(view)
    await expect(engineRequest({ type: 'view' })).resolves.toEqual(view)
  })
})
