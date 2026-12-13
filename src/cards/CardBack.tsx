// Centred gold lattice on deep green. Generated from a grid centred on (120, 168), so a 180-degree
// rotation maps every node onto another node and the back is symmetric (design brief, Card anatomy).
const LATTICE = Array.from({ length: 7 }, (_, col) =>
  Array.from({ length: 7 }, (_, row) => {
    const x = 120 + (col - 3) * 44
    const y = 168 + (row - 3) * 44
    if (x < 24 || x > 216 || y < 24 || y > 312) return ''
    return `M${x} ${y - 18} L${x + 18} ${y} L${x} ${y + 18} L${x - 18} ${y} Z`
  }).join(' '),
).join(' ')

export function CardBack() {
  return (
    <svg className="card-back" viewBox="0 0 240 336" aria-hidden="true" focusable="false">
      <rect className="card-back__field" width="240" height="336" />
      <path className="card-back__lattice" d={LATTICE} />
      <path className="card-back__medallion" d="M120 124 L164 168 L120 212 L76 168 Z" />
      <path className="card-back__rule" d="M10 10 H230 V326 H10 Z M20 20 H220 V316 H20 Z" />
    </svg>
  )
}
