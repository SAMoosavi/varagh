import type { GameHelp } from '../registry'

// specs/bidel/help-copy.md: the third game, in Shelem's shape — deal, play, scoring (AC-19).
export const help: GameHelp = {
  id: 'help-bidel',
  title: 'help.bidel.title',
  sections: [
    { id: 'help-bidel-deal', title: 'help.bidel.deal.title', body: 'help.bidel.deal.body' },
    { id: 'help-bidel-play', title: 'help.bidel.play.title', body: 'help.bidel.play.body' },
    { id: 'help-bidel-score', title: 'help.bidel.score.title', body: 'help.bidel.score.body' },
  ],
  // Bidel's own words, as the board spells them (AC-19): the five terms the copy names, with the
  // senses this game owns.
  vocabulary: [
    { fa: 'بی‌دل', latin: 'Bidel', sense: 'help.vocab.bidel' },
    { fa: 'بی‌بی پیک', latin: 'queen of spades', sense: 'help.vocab.queenOfSpades' },
    { fa: 'دل شکستن', latin: 'hearts broken', sense: 'help.vocab.heartsBroken' },
    { fa: 'پاس', latin: 'pass', sense: 'help.vocab.pass' },
    { fa: 'شلیک', latin: 'shoot the moon', sense: 'help.vocab.shootMoon' },
  ],
}
