import type { GameHelp } from '../registry'

// specs/platform-restructure/spec.md decision 7 and the Pasur deal: three prose sections, then
// the four words the board and Help use (AC-13, AC-19).
export const help: GameHelp = {
  id: 'help-pasur',
  title: 'help.pasur.title',
  sections: [
    { id: 'help-pasur-deal', title: 'help.pasur.deal.title', body: 'help.pasur.deal.body' },
    { id: 'help-pasur-play', title: 'help.pasur.play.title', body: 'help.pasur.play.body' },
    { id: 'help-pasur-score', title: 'help.pasur.score.title', body: 'help.pasur.score.body' },
  ],
  vocabulary: [
    { fa: 'پاسور', latin: 'pasur', sense: 'help.vocab.pasur' },
    { fa: 'سور', latin: 'sur', sense: 'help.vocab.sur' },
    { fa: 'دسته', latin: 'pile', sense: 'help.vocab.pile' },
    { fa: 'یازده', latin: 'eleven', sense: 'help.vocab.eleven' },
  ],
}
