const SLOTS = ['north', 'east', 'south', 'west'] as const

/** Four played cards in a tight diamond; cards occlude like a real trick on felt. */
export function TrickArea() {
  return (
    <div className="trick-area" data-testid="trick-area">
      <div className="trick-area__cluster">
        {SLOTS.map((slot) => (
          <div className="trick-area__slot" data-slot={slot} key={slot} />
        ))}
        {/* Reserved for the trump pill (T11): the table centre carries nothing else. */}
        <div className="trick-area__centre" />
      </div>
    </div>
  )
}
