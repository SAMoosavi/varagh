import { useEffect, useState } from 'react'
import { Table } from './components/Table'
import type { SeatInfo, SeatPosition } from './components/Seat'
import { Menu } from './screens/Menu'

const SAMPLE_SEATS: Record<SeatPosition, SeatInfo> = {
  south: { name: 'You', team: 'a', tricks: 3, active: true, hakem: false, marker: 'Your turn' },
  north: { name: 'Partner', team: 'a', tricks: 3, active: false, hakem: true, marker: 'Hakem' },
  east: { name: 'Nastaran', team: 'b', tricks: 2, active: false, hakem: false, marker: '' },
  west: { name: 'Parviz', team: 'b', tricks: 2, active: false, hakem: false, marker: '' },
}

type Route = 'menu' | 'table'

const readRoute = (): Route => (window.location.hash === '#/table' ? 'table' : 'menu')

export function App() {
  const [route, setRoute] = useState<Route>(readRoute)

  useEffect(() => {
    const sync = () => setRoute(readRoute())
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  return (
    <div className="app-shell">
      {route === 'table' ? (
        <Table title="Hokm" seats={SAMPLE_SEATS} score={{ yourTeam: 2, theirTeam: 1 }} />
      ) : (
        <Menu />
      )}
    </div>
  )
}
