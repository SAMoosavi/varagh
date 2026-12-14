import { useEffect, useState } from 'react'
import { PauseSheet } from './components/PauseSheet'
import { Table } from './components/Table'
import type { SeatInfo, SeatPosition } from './components/Seat'
import { hasLiveHand, useKeepAwake } from './game/keepAwake'
import { useMatch } from './game/useMatch'
import { t } from './i18n'
import { useLocale } from './i18n/useLocale'
import { CardsGallery } from './screens/CardsGallery'
import { Help } from './screens/Help'
import { Match } from './screens/Match'
import { Menu } from './screens/Menu'

const sampleSeats = (): Record<SeatPosition, SeatInfo> => ({
  south: {
    name: t('seat.you'),
    team: 'a',
    tricks: 3,
    active: true,
    hakem: false,
    marker: t('seat.yourTurn'),
  },
  north: {
    name: t('seat.partner'),
    team: 'a',
    tricks: 3,
    active: false,
    hakem: true,
    marker: t('seat.hakem'),
  },
  east: { name: t('seat.opponentRight'), team: 'b', tricks: 2, active: false, hakem: false, marker: '' },
  west: { name: t('seat.opponentLeft'), team: 'b', tricks: 2, active: false, hakem: false, marker: '' },
})

type Route = 'menu' | 'match' | 'table' | 'cards' | 'help' | 'pause'
type Origin = 'menu' | 'pause' | 'match'

const routeOf = (hash: string): Route => {
  const path = hash.split('?')[0]
  if (path === '#/match') return 'match'
  if (path === '#/table') return 'table'
  if (path === '#/cards') return 'cards'
  if (path === '#/help') return 'help'
  if (path === '#/pause') return 'pause'
  return 'menu'
}

/** AC-42/44: the help route carries where it was opened from, so Back can return there. */
const helpOriginOf = (hash: string): Origin => {
  const from = new URLSearchParams(hash.split('?')[1] ?? '').get('from')
  return from === 'pause' ? 'pause' : from === 'match' ? 'match' : 'menu'
}

const ORIGIN_ROUTE: Record<Origin, string> = {
  menu: '#/menu',
  pause: '#/pause',
  match: '#/match',
}

const navigate = (hash: string): void => {
  window.location.hash = hash
}

export function App() {
  const [hash, setHash] = useState(() => window.location.hash)
  // Re-render every screen when the language switches.
  useLocale()

  useEffect(() => {
    const sync = () => setHash(window.location.hash)
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  const route = routeOf(hash)
  // One match for the whole app: leaving the board (menu, pause, Help) keeps it, and the bots wait
  // while the player is not looking at the table.
  const match = useMatch(route === 'match')

  // AC-38/AC-39: keep the screen on exactly while the board shows a live hand. `paused` is a sheet
  // over the board, not a route, so a paused hand keeps the screen on.
  useKeepAwake(route === 'match' && hasLiveHand(match.view))

  return (
    <div className="app-shell">
      {route === 'match' ? (
        <Match
          match={match}
          onMenu={() => navigate('#/menu')}
          onHelp={() => navigate('#/help?from=match')}
        />
      ) : route === 'table' ? (
        <Table title={t('table.title')} seats={sampleSeats()} score={{ yourTeam: 2, theirTeam: 1 }} />
      ) : route === 'cards' ? (
        <CardsGallery />
      ) : route === 'help' ? (
        <Help onBack={() => navigate(ORIGIN_ROUTE[helpOriginOf(hash)])} />
      ) : route === 'pause' ? (
        <PauseSheet
          onResume={() => navigate('#/table')}
          onHelp={() => navigate('#/help?from=pause')}
        />
      ) : (
        <Menu
          live={match.view !== null && match.view.phase !== 'match_complete'}
          onResume={() => navigate('#/match')}
          onPlay={(difficulty) => {
            // Hokm until the Shelem picker lands (T6).
            match.start('hokm', difficulty)
            navigate('#/match')
          }}
          onHelp={() => navigate('#/help?from=menu')}
        />
      )}
    </div>
  )
}
