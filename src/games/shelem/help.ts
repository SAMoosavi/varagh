import type { GameHelp } from '../registry'
import type { ShelemKey } from './i18n'

// research/card-games-rules.md, "Shelem (Rok)"; every sentence maps to a shipped rule and an AC.
// The strings live in ./i18n.ts, so the Help page takes this game's section from the registry.
export const help = {
  id: 'help-shelem',
  title: 'help.shelem.title',
  sections: [
    { id: 'help-shelem-deal', title: 'help.shelem.deal.title', body: 'help.shelem.deal.body' },
    {
      id: 'help-shelem-bidding',
      title: 'help.shelem.bidding.title',
      body: 'help.shelem.bidding.body',
    },
    { id: 'help-shelem-score', title: 'help.shelem.score.title', body: 'help.shelem.score.body' },
  ],
  // AC-45: Shelem's own words, spelled as the board spells them.
  vocabulary: [
    { fa: 'حراج', latin: 'haraj', sense: 'help.vocab.haraj' },
    { fa: 'زمین', latin: 'zamin', sense: 'help.vocab.zamin' },
    { fa: 'اعلام‌کننده', latin: 'elâm-konande', sense: 'help.vocab.declarer' },
    { fa: 'پاس', latin: 'pâs', sense: 'help.vocab.pas' },
    { fa: 'رسید / نرسید', latin: 'resid / naresid', sense: 'help.vocab.result' },
  ],
} satisfies GameHelp & {
  title: ShelemKey
  sections: readonly { id: string; title: ShelemKey; body: ShelemKey }[]
  vocabulary: readonly { fa: string; latin: string; sense: ShelemKey }[]
}
