import { useEffect, useState } from 'react'
import { PauseSheet } from './components/PauseSheet'
import { Table } from './components/Table'
import type { SeatInfo, SeatPosition } from './components/Seat'
import { t } from './i18n'
import { useLocale } from './i18n/useLocale'
import { CardsGallery } from './screens/CardsGallery'
import { Help } from './screens/Help'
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

type Route = 'menu' | 'table' | 'cards' | 'help' | 'pause'

const routeOf = (hash: string): Route => {
  const path = hash.split('?')[0]
  if (path === '#/table') return 'table'
  if (path === '#/cards') return 'cards'
  if (path === '#/help') return 'help'
  if (path === '#/pause') return 'pause'
  return 'menu'
}

/** AC-42/44: the help route carries where it was opened from, so Back can return there. */
const helpOriginOf = (hash: string): Route =>
  new URLSearchParams(hash.split('?')[1] ?? '').get('from') === 'pause' ? 'pause' : 'menu'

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

  return (
    <div className="app-shell">
      {route === 'table' ? (
        <Table title={t('table.title')} seats={sampleSeats()} score={{ yourTeam: 2, theirTeam: 1 }} />
      ) : route === 'cards' ? (
        <CardsGallery />
      ) : route === 'help' ? (
        <Help onBack={() => navigate(helpOriginOf(hash) === 'pause' ? '#/pause' : '#/menu')} />
      ) : route === 'pause' ? (
        <PauseSheet
          onResume={() => navigate('#/table')}
          onHelp={() => navigate('#/help?from=pause')}
        />
      ) : (
        <Menu onHelp={() => navigate('#/help?from=menu')} />
      )}
    </div>
  )
}
