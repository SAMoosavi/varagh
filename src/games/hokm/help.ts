import type { GameHelp } from '../registry'

// research/card-games-rules.md, "Hokm — 4 players, 2 fixed partnerships": every sentence in the
// dictionary bodies maps to a line of that section, in order. AC-13: Hokm owns this copy.
export const help: GameHelp = {
  id: 'help-hokm',
  title: 'help.hokm.title',
  sections: [
    { id: 'help-deal', title: 'help.deal.title', body: 'help.deal.body' },
    { id: 'help-trump', title: 'help.trump.title', body: 'help.trump.body' },
    { id: 'help-play', title: 'help.play.title', body: 'help.play.body' },
    { id: 'help-score', title: 'help.score.title', body: 'help.score.body' },
    { id: 'help-rotation', title: 'help.rotation.title', body: 'help.rotation.body' },
  ],
  // AC-43 / AC-11: the researched vocabulary, spelled exactly as in the research table.
  vocabulary: [
    { fa: 'حاکم', latin: 'hâkem', sense: 'help.vocab.hakem' },
    { fa: 'حکم', latin: 'hokm', sense: 'help.vocab.hokm' },
    { fa: 'کت', latin: 'kot', sense: 'help.vocab.kot' },
    { fa: 'حکم‌کتی', latin: 'hâkem-koti', sense: 'help.vocab.hokmKoti' },
    { fa: 'دل', latin: 'del', suit: 'hearts', sense: 'help.vocab.hearts' },
    { fa: 'خشت', latin: 'khesht', suit: 'diamonds', sense: 'help.vocab.diamonds' },
    { fa: 'پیک', latin: 'pik', suit: 'spades', sense: 'help.vocab.spades' },
    { fa: 'گشنیز', latin: 'geshniz', suit: 'clubs', sense: 'help.vocab.clubs' },
    { fa: 'آس / تک', latin: 'âs / tak', sense: 'help.vocab.ace' },
    { fa: 'شاه', latin: 'shâh', sense: 'help.vocab.king' },
    { fa: 'بی‌بی', latin: 'bibi', sense: 'help.vocab.queen' },
    { fa: 'سرباز', latin: 'sarbâz', sense: 'help.vocab.jack' },
  ],
}
