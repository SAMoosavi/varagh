# Varagh — design brief (T2 / T4 art direction)

Owner: team lead (design gate). Implemented by `developer`. Binding for T2 and T4; deviations need a
note in the step report. Verified by screenshot + axe + contrast gates, never by assertion.

## Taste preflight

```
Domain:           consumer mobile card game (Iranian audience, fa-first, en second)
Audience & tone:  first-time learners to experienced hokm players; warm, confident, premium
Mood:             "an expensive table" — real felt, ivory stock, restrained gold. Not casino kitsch.
Motion depth:     subtle feedback only (card lift, trick settle, screen fade). Reduced-motion = instant.
Layout family:    fixed table composition (game); editorial stack with one hero (menu);
                  dense typographic index (Help, card gallery).
Reference anchor: classic casino table, mid-century European card stock; Persian typography quality,
                  no Persian-motif ornament (the user chose classic casino, not miniature).
```

## Non-negotiables

- One theme, no dark mode, no theme picker. Every value from `tokens.css`; no hex/px literals in
  components (grep gate in `pnpm lint`).
- Zero emoji, no font-glyph suits, no raster card art. No em/en dashes in **prose**; the one
  exception is the score separator, which is an en dash with thin spaces (`3 – 1`, `۳ – ۱`) because
  that is how AC-12 specifies it.
- `danger` (#C4442E) is 2.74:1 on felt: it may only appear on ivory surfaces, never as felt text or
  an icon. `felt.line` (1.36:1) is a decorative separator only; it never carries meaning alone.
- Suit = shape + text everywhere (AC-49). Trump = gold pill with suit glyph + word (AC-37).
- Text contrast >= 4.5:1; UI/icon >= 3:1, measured with the kit gate, both locales.
- Tap targets >= 44x44 even where the visual is smaller, with one measured exception: the fanned
  hand. The card box is 56x78, thirteen cards cannot expose 44 px each in 360 px, so overlapped
  cards expose >= 24 px (WCAG 2.2 AA 2.5.8) and the last card is fully exposed. Measured in
  `e2e/match.spec.ts` from the rendered rects at 13 cards.

## Tokens (intent-first)

```
felt.base        #0B3428   deep green, matte
felt.edge        #082A20   vignette only, no texture image
felt.line        #1D4A3A   hairlines / seat separators
ink.on-felt      #F3EEE2   primary text on felt   (check >= 4.5:1 on felt.base)
ink.muted        #B9CBBF   secondary text on felt (check >= 4.5:1)
gold             #C9A24B   single accent: trump pill, focus ring, active turn ring (5.70:1 on felt)
gold.soft        #8C7434   hairline / non-text only (4.21:1 on ivory: never text)
card.face        #FBF7EC   warm ivory
card.ink         #17130F   off-black, never #000 (17.26:1 on ivory)
card.red         #B3261E   hearts/diamonds (6.11:1 on ivory)
card.line        #D9CDB6   card hairline
card.back        #0F3D2F   back field, gold lattice at ~20% opacity
danger           #C4442E   only for confirm-leave, never decoration
```

Measured (kit `contrast.py`): ink.on-felt 11.81:1, ink.muted 8.04:1, card.ink 17.26:1, card.red
6.11:1. All text pairs pass AA normal; gold on felt passes text at 5.70:1 but is still used as
accent/non-text only.

**Resolved by the user 2026-12-13.** `--surface-line #1D4A3A` is 1.36:1 on the felt, below the 3:1
WCAG 2.2 AA 1.4.11 wants for a boundary that identifies a control. Decision: **(a) a new
`--control-line` token at ≈3:1 (`#3F866C`) on every interactive border** (menu buttons, Help's Back,
the section index, the pause sheet, any future control); `--surface-line` stays the hairline for
dividers and panel edges, where contrast is not a conformance requirement. A control whose border is
the only thing marking it out must never use `--surface-line` again.

Type: **Vazirmatn** (bundled woff2, OFL) for both languages: it is a strong Persian UI face and has
Latin glyphs, so one family keeps the two locales identical in rhythm. Scale: 12 / 14 / 16 / 20 / 26 /
34 with display at 34 only on menu/end screens (>= 2.1x body; the table has no room for more).
Tabular figures for scores and trick counts (`font-variant-numeric: tabular-nums`).

Spacing: 4 px rhythm, semantic steps 4 / 8 / 12 / 16 / 24 / 32 / 48. Radius: 6 (card), 10 (sheets),
999 (pills). Shadow: one soft card shadow and one sheet shadow, nothing else.

## Card anatomy (T4)
- 5:7 aspect, `viewBox 0 0 240 336`, `width:100%`, container fixed by CSS (no CLS).
- Ivory field, 1 px hairline, 6 px radius at 96 px width, soft shadow.
- Index top-left (rank above suit glyph) **and** the classic 180-degree mirrored index bottom-right.
  Both stay Latin (`A K Q J 10 ... 2`) in every locale. Card internals `direction: ltr` — a card never
  mirrors, in any locale. Index: rank cap-height 44 units, suit glyph 24 units (not 15 — a real deck
  has a corner suit roughly half the rank height), 3-unit gap, inset 16 units. The resulting index
  block is ≤ 40 wide × 71 tall. Only `10` is condensed (`textLength`) so it fits 40.
- **Fidelity bar, measured not felt.** A face must read like a real playing card at 220 px and stay
  legible at 96 px:
  - pip height ≈ 19% of the card width (44–48 units on a 240-wide card), not the 14% that looked
    like clip-art;
  - the pip band (first row's top edge to last row's bottom edge) spans **≥ 55% of the card height**;
  - no pip rectangle may intersect either index cartouche (top-left, bottom-right) — where a pip would,
    move it inward along the classic convention;
  - both facts are asserted in `src/test/cards.test.ts`, not eyeballed.
- **Suit glyphs, one path each on a 24×24 grid**, drawn with straight/arc commands only, symmetric
  about the vertical axis, filled with `--card-red` (hearts/diamonds) or `--card-ink`
  (spades/clubs):
  - hearts (دل): two circular lobes, point at the bottom, no stem.
  - diamonds (خشت): a rhombus, 10 wide at the waist, 22 tall, corners sharp.
  - spades (پیک): inverted heart on a 4-unit stem with a flared foot.
  - clubs (گشنیز): three equal lobes at 120 degrees on a stem with the same flared foot.
  The four glyphs must be distinguishable at **12 px** and must not rely on colour.
- Body: pip layouts for 2-10 on the **classic 3-column grid** (columns at x = 78 / 120 / 162), with
  the bottom half mirrored: 2 = two centre cells, 3 = three centre cells, 4 = four corners, 5 =
  corners + centre, 6 = two columns of three, 7 = 6 + one centre pip above, 8 = 6 + two centre pips,
  9 = two columns of four + centre, 10 = two columns of four + two centre pips. Pips are **46 units
  tall** (19% of the width), filled, no outline. The four row centres must be chosen so the pip band
  spans ≥ 55% of the card height and no pip touches an index cartouche — those are the constraints;
  the exact y values follow from them.
- Ace: one large pip, **120 units tall**, centred, with **no frame of its own** — the inner rule is the
  only frame on a face. (Three concentric rectangles read as a printed form, not a card; verified at
  220 px before the pip frame was removed.)
- Court art: one `CourtArt` component + `courtMeta.ts` (rank → headgear, shoulder, accessory).
  **K, Q, J are distinguishable at 96 px by silhouette alone**, in grayscale:
  - **K**: closed crown (three points, solid band), square shoulders, holds a sword upright on the
    suit side.
  - **Q**: open circlet with a hanging veil, sloped shoulders, holds a single flower.
  - **J**: soft cap with a feather, one shoulder turned, holds nothing — the sleeve carries the
    suit colour instead.
  **Composition, and this is where the first draft failed**: the figure is a *person*, not a head on
  a bottle. Head circle sits directly on the garment (no neck gap), shoulders ≥ 55% of the card width,
  a lapel V reads at 96 px, and the whole figure plus its frame occupies **≥ 60% of the card height**
  and is centred. Heads are plain shapes with **no facial features** (no eyes, no mouth, no
  gradients-as-shading): identity is headgear, shoulder line and accessory. Two weights only: 3-unit
  ink outline and one warm half-tone fill (`--card-half`), plus the suit accessory in `--suit-*`.
  A court figure's bounding box height is asserted in the test.
- **One inner rule on every face**, inset 12 units, 1 unit, `--card-line`, `rx` 4: the frame belongs
  to the card, not to the figure. Both index cartouches sit inside it, the figure sits inside it, and
  nothing is ever drawn *behind* a frame (a rule that disappears under the art reads as stray lines,
  which is exactly what a frame drawn behind a court figure looks like). No face carries a second
  frame, and the court cards carry no frame of their own.
- Back: centred diamond lattice in gold on deep green, symmetric under 180-degree rotation, legible
  at 48 px, no text, no logo, no raster.
- Illegal card: 40% opacity + no lift + `aria-disabled`, still focusable, never `disabled`.
- Legal hover/focus: 4 px lift (2 px under reduced motion), gold focus ring outside the card.
- Gallery (`#/cards`) is the proof: 53 faces at 96 px and 220 px in a grid, plus a grayscale toggle
  that must be a CSS filter on the gallery container (not a second set of assets).

## Table (T2)

- Portrait 360x640 base. Regions: header (44), north seat (72), trick area (flex), east/west seats
  (72 wide), south hand rail (flex, 96), safe-area padding.
- Seats: small team dot + name + trick count; the active seat gets the gold ring, the hākem a thin
  gold underline, never colour alone. **Team is a shape, not a colour:** your team's dot is filled,
  theirs is a hollow ring, both in `ink.*`. Gold means exactly one thing on this board — whose turn /
  what is trump / which trick slot won. Never gold for a team, a name or decoration.
- Scoreboard lives in the **header** (right side), tabular, a bidi island: `3 – 1`, `۳ – ۱`.
- Trump pill: **above the trick cluster**, centred on the trick region, never on top of a played
  card. The free centre inside the diamond is ~12x12 px at a 64 px card and a `--space-12` gap, so a
  pill there covers the inner pips of the north and south cards (measured in play, 2026-12-13). The
  centre inside the diamond stays reserved for the winning-slot outline; nothing else is placed
  there.
- Trick area: four slots in a **tight diamond** — a card plus one `--space-12` gap at most between
  facing edges (the north/south and west/east pairs), cluster no taller than ~260 px, optically
  centred in the region. A trick must read as one object; four cards scattered 150 px apart read as
  four unrelated things. Diagonal neighbours overlap like a real thrown-in pile, so the **empty
  state is one faint rounded outline around the whole cluster** — four crossing dashed rectangles
  read as a rendering bug, not as a table. Cards arrive from the seat direction; the winner slot
  keeps a gold outline for the hold (600 ms legible; 740 ms on the clock, arrival included).
- Menu: single hero wordmark (fa + en lockup), one primary action, difficulty as three segmented
  options, language switch as a quiet **two-state control of equal weight** whose options are named
  in their own language (`English` / `فارسی`), active = ivory text + gold underline. One thing leads.
- Help: editorial stack, max 65ch, sticky section index on narrow screens as a scrollable strip;
  vocabulary table with suit glyphs. The menu must expose a quiet entry point to Help.
- No poker chips, no neon, no glossy bevels, no all-caps eyebrows, no "SECTION 01".
- **The board mirrors in RTL (AC-7) and nothing else does.** Text flows change direction; card faces,
  the trick pile's slot geometry and card order never mirror. Because seats mirror, **no seat label may
  encode a direction** ("right opponent" is forbidden) — use names. The turn ring is the only
  directional cue and it mirrors with the board, which is why T10/T11 must confirm the on-screen turn
  order stays consistent with AC-17 after mirroring.
- `--card-half` = `#E0D2AE` is the single warm half-tone used by court art: 1.40:1 against
  `--card-face`, which is correct for a decorative wash (it carries no information on its own), and
  `--card-ink` on it measures 12.3:1, so the outline and detail lines stay comfortably legible.

## Gates

`pnpm e2e` screenshots at 360x640 in en and fa; axe zero violations; contrast pairs measured; gallery
53 faces at 96/220 px; grayscale court check; reduced-motion run.
