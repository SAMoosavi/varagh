import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: () => false }))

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
})

describe('hasLiveHand', () => {
  it('counts the phases with a hand on screen, never the end screen (AC-38)', async () => {
    const { hasLiveHand } = await load(undefined)
    for (const phase of ['trump_call', 'playing', 'hand_complete'] as const) {
      expect(hasLiveHand({ phase }), phase).toBe(true)
    }
    expect(hasLiveHand({ phase: 'match_complete' })).toBe(false)
    expect(hasLiveHand(null)).toBe(false)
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
