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
- Tap targets >= 44x44 even where the visual is smaller (hand cards overlap).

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
  Both stay Latin (`A K Q J 10 ... 2`) in every locale. Card internals `direction: ltr`.
- Body: pip layouts for 2-10 on the classic grid (not a re-invention), single large pip for A with a
  fine double-rule frame, court art for J/Q/K.
- Pips and suit glyphs are geometric SVG paths with token fills, symmetrical where the classic deck is
  symmetrical.
- Court art: one `CourtArt` component + `courtMeta.ts`; **K, Q, J must be distinguishable at 96 px by
  shape alone** (crown vs. veil/circlet vs. cap-and-feather; different shoulder line and accessory),
  each with a suit accessory. Grayscale check in the gallery. No faces rendered as photos, no
  gradients-as-shading: flat ink lines + one warm half-tone fill.
- Back: centered diamond lattice in gold on deep green, symmetric under 180-degree rotation, legible
  at 48 px, no text, no logo.
- Illegal card: 40% opacity + no lift + `aria-disabled`, still focusable, never `disabled`.
- Legal hover/focus: 4 px lift (2 px under reduced motion), gold focus ring outside the card.

## Table (T2)

- Portrait 360x640 base. Regions: header (44), north seat (72), trick area (flex), east/west seats
  (72 wide), south hand rail (flex, 96), safe-area padding.
- Seats: small team dot + name + trick count; the active seat gets the gold ring, the hākem a thin
  gold underline, never colour alone. **Team is a shape, not a colour:** your team's dot is filled,
  theirs is a hollow ring, both in `ink.*`. Gold means exactly one thing on this board — whose turn /
  what is trump / which trick slot won. Never gold for a team, a name or decoration.
- Scoreboard lives in the **header** (right side), tabular, a bidi island: `3 – 1`, `۳ – ۱`. The
  **centre of the table is reserved** for the trump pill and the winning-slot outline; nothing else
  is placed there.
- Trick area: four slots in a **tight diamond** — a card plus one `--space-12` gap at most between
  facing edges (the north/south and west/east pairs), cluster no taller than ~260 px, optically
  centred in the region. A trick must read as one object; four cards scattered 150 px apart read as
  four unrelated things. Diagonal neighbours overlap like a real thrown-in pile, so the **empty
  state is one faint rounded outline around the whole cluster** — four crossing dashed rectangles
  read as a rendering bug, not as a table. Cards arrive from the seat direction; the winner slot
  keeps a gold outline until the 600 ms hold ends.
- Menu: single hero wordmark (fa + en lockup), one primary action, difficulty as three segmented
  options, language switch as a quiet **two-state control of equal weight** whose options are named
  in their own language (`English` / `فارسی`), active = ivory text + gold underline. One thing leads.
- Help: editorial stack, max 65ch, sticky section index on narrow screens as a scrollable strip;
  vocabulary table with suit glyphs. The menu must expose a quiet entry point to Help.
- No poker chips, no neon, no glossy bevels, no all-caps eyebrows, no "SECTION 01".

## Gates

`pnpm e2e` screenshots at 360x640 in en and fa; axe zero violations; contrast pairs measured; gallery
53 faces at 96/220 px; grayscale court check; reduced-motion run.
