# Hokm & Shelem — rules research (source-backed)

Collected 2026-12-13 for the Varagh project. Primary sources, cross-checked:

- John McLeod, *Hokm* — https://www.pagat.com/whist/hokm.html (4/3/2-player, deal, scoring)
- John McLeod, *Card games in Iran* — https://www.pagat.com/national/iran.html (Persian suit/rank names, Shelem = Rok)
- Wikipedia, *Court piece* (Hokm) — https://en.wikipedia.org/wiki/Court_piece
- Wikipedia, *Shelem* — https://en.wikipedia.org/wiki/Shelem
- Cross-check: varaq.app/games/hokm/rules, shelem.games, shelmon.com/rules/en

## Persian card vocabulary (from pagat, Iran page)

| Concept | Persian | Notes |
|---|---|---|
| hearts | دل (del) | |
| diamonds | خشت (khesht) | |
| spades | پیک (pik) | |
| clubs | گشنیز (geshniz) / خاج (khâj) | coriander |
| ace | آس / تک (tak) | |
| king | شاه (shâh) | |
| queen | بی‌بی (bibi) | |
| jack | سرباز (sarbâz) | soldier |
| trump | حکم (hokm) / رنگ (rang) | "hokm" literally = command |
| trump-caller | حاکم (hâkem) | receives first cards, calls trump, leads first trick |
| winning first 7 tricks | کت (kot) | |
| kot against the hâkem's team | حکم‌کت / حکم‌کتی | 3 points |

## Hokm — 4 players, 2 fixed partnerships, partners sit opposite

- 52-card French deck. Rank A K Q J 10 … 2 (A high). Play is **anticlockwise**.
- Hâkem: first hand chosen randomly (in the app: random seat; no ace-flip ceremony needed).
- Deal: all 52 cards in three rounds — 5 cards to each player, then 4, then 4. Hâkem receives first.
- **Hâkem declares trump after seeing only his first 5 cards.** Deal pauses (in the app: trump screen shows the 5 cards, remaining 8 dealt after).
- Hâkem leads trick 1. Must follow suit if able; otherwise any card. Highest trump wins; else highest of led suit. Trick winner leads next.
- Hand ends as soon as a team has **7 tricks** (13 tricks total).
- Scoring: normal win = **1**; hâkem's team wins first 7 tricks (opponents took none) = **2** (kot); opponents win first 7 tricks = **3** (hâkem-koti). First team to **7 points** wins the match.
- Hâkem/deal rotation: if hâkem's team wins, hâkem keeps the role and same dealer deals again. If the other team wins, the turn to deal passes to the right (previous hâkem deals and the player to his right becomes hâkem).
- Common house variants (documented, not v1 defaults): re-deal if hâkem holds no court card; "under-ten" re-deal.
- 2- and 3-player variants exist; **out of scope for v1**.

Sources: pagat Hokm (above), Wikipedia Court piece §Basic rules, §Scoring.

## Shelem (Rok) — 4 players, 2 partnerships

- 52-card deck, play anticlockwise. Each player gets **12 cards** in batches of 4; **4 cards form the widow (زمین)**.
- Card points: **A = 10, 10 = 10, 5 = 5**, others 0. **Each trick is worth +5.** Total in play = **165**.
- Bidding: starts with eldest hand, in multiples of 5, minimum **100**, maximum 165. A pass is final for that hand. Highest bidder = declarer.
- Declarer takes the 4 widow cards, then discards 4 face down; the discard pile counts as declarer's team's first trick (points included).
- Declarer leads; **the suit of the first card led becomes trump**. Standard whist trick play (follow suit if able; highest trump wins; else highest of suit led).
- Scoring per hand: each party scores card points in tricks won + 5 per trick.
  - Declarer team made ≥ bid: scores what it made (no bonus above bid; bid is a floor).
  - Declarer team failed: loses the bid value; doubled (loses 2× bid) in the common variant when it also made fewer points than the opponents.
  - Opponents always score exactly what they made.
  - All 13 tricks (slam/shelem): 330 points (variant: bid × 2).
- Match target: configurable (commonly 1200 / 700 / 5 hands). App default: first to 1200.
- Optional modes (Nares, Ace-Nares, Sarres) exist; **out of scope for v1**, may appear in Help as "variants".

Sources: Wikipedia Shelem; pagat Iran page (point structure); shelmon.com rules.

## Product implications captured for the spec

- Rules text must be available in Help in **both en and fa**, with the Persian terms above.
- Hokm engine is a strict subset of a trick-taking engine → build the shared core once, add Shelem bidding/scoring on top.
- Screen must stay awake during play (mobile).
