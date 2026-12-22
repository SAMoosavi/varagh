import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HokmState } from '../games/registry'
import { SAMPLE_RESPONSE } from './sample'

// One switchable transport: the browser path (default) and the native plugin path share this module.
const tauri = vi.hoisted(() => ({ native: false, invoke: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: tauri.invoke, isTauri: () => tauri.native }))

type StubDocument = { visibilityState: string; addEventListener: ReturnType<typeof vi.fn> }

const fakeDocument = (): StubDocument => ({ visibilityState: 'visible', addEventListener: vi.fn() })

/** A fresh module per test: `want` and the sentinel are module state, like the app's one hand. */
const load = async (wakeLock: unknown, doc: StubDocument = fakeDocument()) => {
  vi.resetModules()
  vi.stubGlobal('document', doc)
  vi.stubGlobal('navigator', { wakeLock })
  return { ...(await import('../game/keepAwake')), doc }
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

afterEach(() => {
  vi.unstubAllGlobals()
  tauri.native = false
  tauri.invoke.mockReset()
})

describe('registry live phases', () => {
  it('counts the phases with a hand on screen, never the end screen (AC-38)', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
    vi.stubGlobal('document', { documentElement: {} })
    vi.stubGlobal('navigator', { language: 'en' })
    const { REGISTRY } = await import('../games/registry')
    const base = SAMPLE_RESPONSE.view.state as HokmState & { game: 'hokm' }
    for (const phase of ['trump_call', 'playing', 'hand_complete'] as const) {
      expect(REGISTRY.hokm.isLive({ ...base, phase }), phase).toBe(true)
    }
    expect(REGISTRY.hokm.isLive({ ...base, phase: 'match_complete' })).toBe(false)
  })
})

describe('wake lock', () => {
  it('is a silent no-op where navigator.wakeLock is absent', async () => {
    const { engage, release } = await load(undefined)
    engage()
    release()
    await flush()
  })

  it('asks once per live stretch and releases idempotently', async () => {
    const released = vi.fn(async () => undefined)
    const request = vi.fn(async () => ({ release: released, addEventListener: vi.fn() }))
    const { engage, release } = await load({ request })

    engage()
    engage()
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    expect(request).toHaveBeenCalledWith('screen')

    release()
    release()
    await vi.waitFor(() => expect(released).toHaveBeenCalledTimes(1))
  })

  it('survives a rejected request without surfacing anything', async () => {
    const request = vi.fn(async () => {
      throw new DOMException('not a user gesture', 'NotAllowedError')
    })
    const { engage, release } = await load({ request })

    engage()
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    release()
    await flush()
  })

  it('releases when the tab hides and re-acquires when it returns', async () => {
    const released = vi.fn(async () => undefined)
    const request = vi.fn(async () => ({ release: released, addEventListener: vi.fn() }))
    const { engage, doc } = await load({ request })

    engage()
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))

    doc.visibilityState = 'hidden'
    const listener = doc.addEventListener.mock.calls[0]?.[1] as () => void
    listener()
    await vi.waitFor(() => expect(released).toHaveBeenCalledTimes(1))

    doc.visibilityState = 'visible'
    listener()
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2))
  })
})

describe('native plugin path (Tauri)', () => {
  it('engages once and always sends the release (AC-38, AC-39)', async () => {
    tauri.native = true
    const { engage, release } = await load(undefined)

    engage()
    engage()
    await vi.waitFor(() => expect(tauri.invoke).toHaveBeenCalledTimes(1))
    expect(tauri.invoke).toHaveBeenLastCalledWith('plugin:keep-awake|set_keep_awake', { awake: true })

    // A release is never deduped: a failed engage has no later toggle to turn the flag off again.
    release()
    release()
    await vi.waitFor(() =>
      expect(tauri.invoke).toHaveBeenLastCalledWith('plugin:keep-awake|set_keep_awake', { awake: false }),
    )
  })

  it('does not believe a failed engage: the next engage tries again', async () => {
    tauri.native = true
    tauri.invoke.mockRejectedValueOnce(new Error('plugin missing'))
    const { engage, release } = await load(undefined)

    engage()
    await vi.waitFor(() => expect(tauri.invoke).toHaveBeenCalledTimes(1))
    release()
    await vi.waitFor(() => expect(tauri.invoke).toHaveBeenCalledTimes(2))
    engage()
    await vi.waitFor(() => expect(tauri.invoke).toHaveBeenCalledTimes(3))
    expect(tauri.invoke).toHaveBeenLastCalledWith('plugin:keep-awake|set_keep_awake', { awake: true })
  })
})
