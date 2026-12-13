// Court ranks carry identity by silhouette, never by a face (design brief, Card anatomy):
// headgear + shoulder line + accessory must separate K, Q and J at 96 px, also in grayscale.
export type CourtRank = 'J' | 'Q' | 'K'
export type CourtHeadgear = 'crown' | 'circlet' | 'cap'
export type CourtShoulders = 'square' | 'sloped' | 'turned'
export type CourtAccessory = 'sword' | 'flower' | 'none'

export interface CourtMeta {
  headgear: CourtHeadgear
  shoulders: CourtShoulders
  accessory: CourtAccessory
  /** Where the suit-coloured emblem sits: chest below the lapel, flower head, sleeve patch. */
  emblem: { x: number; y: number }
}

export const COURT_META: Record<CourtRank, CourtMeta> = {
  // closed crown with three points and a solid band, square shoulders, a sword held upright
  K: { headgear: 'crown', shoulders: 'square', accessory: 'sword', emblem: { x: 120, y: 242 } },
  // open circlet with a hanging veil, sloped shoulders, a single flower
  Q: { headgear: 'circlet', shoulders: 'sloped', accessory: 'flower', emblem: { x: 176, y: 120 } },
  // soft cap with a feather, one shoulder turned, no accessory: the sleeve carries the suit
  J: { headgear: 'cap', shoulders: 'turned', accessory: 'none', emblem: { x: 160, y: 204 } },
}
