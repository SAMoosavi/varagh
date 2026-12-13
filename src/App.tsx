import { useState } from 'react'
import { engineRequest } from './ipc/client'
import type { MatchView } from './ipc/types'

export function App() {
  const [view, setView] = useState<MatchView | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function startMatch() {
    setError(null)
    try {
      await engineRequest({ type: 'start_match', seed: null, difficulty: 'normal' })
      const response = await engineRequest({ type: 'view' })
      setView(response.view)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  return (
    <main>
      <h1>Varagh</h1>
      <button type="button" onClick={() => void startMatch()}>
        Start a match
      </button>
      {error !== null && <p role="alert">{error}</p>}
      {view !== null && <pre>{JSON.stringify(view, null, 2)}</pre>}
    </main>
  )
}
