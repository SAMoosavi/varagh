import { useEffect, useState } from 'react'
import { Table } from './components/Table'
import type { SeatInfo, SeatPosition } from './components/Seat'
import { t } from './i18n'
import { useLocale } from './i18n/useLocale'
import { CardsGallery } from './screens/CardsGallery'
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

type Route = 'menu' | 'table' | 'cards'

const readRoute = (): Route => {
  if (window.location.hash === '#/table') return 'table'
  if (window.location.hash === '#/cards') return 'cards'
  return 'menu'
}

export function App() {
  const [route, setRoute] = useState<Route>(readRoute)
  // Re-render every screen when the language switches.
  useLocale()

  useEffect(() => {
    const sync = () => setRoute(readRoute())
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  return (
    <div className="app-shell">
      {route === 'table' ? (
        <Table title={t('table.title')} seats={sampleSeats()} score={{ yourTeam: 2, theirTeam: 1 }} />
      ) : route === 'cards' ? (
        <CardsGallery />
      ) : (
        <Menu />
      )}
    </div>
  )
}
