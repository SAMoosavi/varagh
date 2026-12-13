const PLACEHOLDER_SLOTS = 7

/** Bottom rail: action slots either side of the hand, hand cards land in the middle. */
export function HandRail() {
  return (
    <div className="hand-rail" data-testid="hand-rail">
      <div className="hand-rail__action" aria-hidden="true" />
      <div className="hand-rail__cards" aria-hidden="true">
        {Array.from({ length: PLACEHOLDER_SLOTS }, (_, index) => (
          <div className="hand-rail__card" key={index} />
        ))}
      </div>
      <div className="hand-rail__action" aria-hidden="true" />
    </div>
  )
}
