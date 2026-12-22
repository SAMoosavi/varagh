import { useEffect, useState } from 'react'
import { PauseSheet } from './components/PauseSheet'
import { Frame } from './components/Frame'
import { HandRail } from './components/HandRail'
import { Seats } from './components/Seats'
import type { SeatView } from './components/Seat'
import { TrickArea } from './components/TrickArea'
import { useKeepAwake } from './game/keepAwake'
import { useMatch } from './game/useMatch'
import { REGISTRY } from './games/registry'
import { t } from './i18n'
import { useLocale } from './i18n/useLocale'
import { CardsGallery } from './screens/CardsGallery'
import { Help } from './screens/Help'
import { Match } from './screens/Match'
import { Menu, rememberGame } from './screens/Menu'

const sampleSeats = (): SeatView[] => [
  {
    side: 'north',
    name: t('seat.partner'),
    tricks: 3,
    active: false,
    mark: true,
    marker: t('seat.hakem'),
    own: true,
  },
  {
    side: 'west',
    name: t('seat.opponentLeft'),
    tricks: 2,
    active: false,
    mark: false,
    marker: '',
    own: false,
  },
  {
    side: 'east',
    name: t('seat.opponentRight'),
    tricks: 2,
    active: false,
    mark: false,
    marker: '',
    own: false,
  },
  {
    side: 'south',
    name: t('seat.you'),
    tricks: 3,
    active: true,
    mark: false,
    marker: t('seat.yourTurn'),
    own: true,
  },
]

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
  useKeepAwake(
    route === 'match' &&
      match.view !== null &&
      REGISTRY[match.view.state.game].isLive(match.view.state),
  )

  return (
    <div className="app-shell">
      {route === 'match' ? (
        <Match
          match={match}
          onMenu={() => navigate('#/menu')}
          onHelp={() => navigate('#/help?from=match')}
        />
      ) : route === 'table' ? (
        <Frame title={t('table.title')} score={{ yourTeam: 2, theirTeam: 1 }}>
          <Seats
            seats={sampleSeats()}
            center={<TrickArea />}
            rail={<HandRail />}
          />
        </Frame>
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
          live={
            match.view !== null && REGISTRY[match.view.state.game].isLive(match.view.state)
          }
          onResume={() => navigate('#/match')}
          onPlay={(game, difficulty) => {
            rememberGame(game)
            match.start(game, difficulty)
            navigate('#/match')
          }}
          onHelp={() => navigate('#/help?from=menu')}
        />
      )}
    </div>
  )
}
