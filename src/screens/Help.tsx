import { SuitGlyph, type Suit } from '../cards'
import { GAME_IDS, REGISTRY, type GameHelp } from '../games/registry'
import { t, type Key } from '../i18n'
import { useLocale } from '../i18n/useLocale'

export interface HelpProps {
  /** AC-42/44: the caller owns the origin, so Back can return to the menu or the pause sheet. */
  onBack: () => void
}

interface VocabularyRow {
  /** Persian term and Latin gloss carry no translation; only the sense column is localised. */
  fa: string
  latin: string
  suit?: Suit
  sense: Key
}

// research/card-games-rules.md, "Shelem (Rok)"; every sentence maps to a shipped rule and an AC.
const SHELEM: GameHelp = {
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
  vocabulary: [],
}

// specs/bidel/help-copy.md: the third game, in Shelem's shape — deal, play, scoring (AC-19).
const BIDEL: GameHelp = {
  id: 'help-bidel',
  title: 'help.bidel.title',
  sections: [
    { id: 'help-bidel-deal', title: 'help.bidel.deal.title', body: 'help.bidel.deal.body' },
    { id: 'help-bidel-play', title: 'help.bidel.play.title', body: 'help.bidel.play.body' },
    { id: 'help-bidel-score', title: 'help.bidel.score.title', body: 'help.bidel.score.body' },
  ],
  vocabulary: [],
}

// AC-43 / AC-11: the researched vocabulary, spelled exactly as in the research table.
const LEGACY_VOCABULARY: ReadonlyArray<VocabularyRow> = [
  // Shelem's own words, spelled as the board spells them (AC-45).
  { fa: 'حراج', latin: 'haraj', sense: 'help.vocab.haraj' },
  { fa: 'زمین', latin: 'zamin', sense: 'help.vocab.zamin' },
  { fa: 'اعلام‌کننده', latin: 'elâm-konande', sense: 'help.vocab.declarer' },
  { fa: 'پاس', latin: 'pâs', sense: 'help.vocab.pas' },
  { fa: 'رسید / نرسید', latin: 'resid / naresid', sense: 'help.vocab.result' },
  // Bidel's own words, as the board spells them (AC-19). The terms are the copy's; the senses are
  // this task's own prose, because specs/bidel/help-copy.md gives the five terms and no meanings.
  { fa: 'بی‌دل', latin: 'Bidel', sense: 'help.vocab.bidel' },
  { fa: 'بی‌بی پیک', latin: 'queen of spades', sense: 'help.vocab.queenOfSpades' },
  { fa: 'دل شکستن', latin: 'hearts broken', sense: 'help.vocab.heartsBroken' },
  { fa: 'پاس', latin: 'pass', sense: 'help.vocab.pass' },
  { fa: 'شلیک', latin: 'shoot the moon', sense: 'help.vocab.shootMoon' },
]

function Prose({ group }: { group: GameHelp }) {
  return (
    <>
      <h2 className="help__part" id={group.id}>
        {t(group.title)}
      </h2>
      {group.sections.map((section) => (
        <section key={section.id} id={section.id} className="help__section">
          <h3>{t(section.title)}</h3>
          <p>{t(section.body)}</p>
        </section>
      ))}
    </>
  )
}

export function Help({ onBack }: HelpProps) {
  useLocale()

  // AC-13: a game's Help prose and vocabulary come from its registry entry; no game is named here.
  const groups = GAME_IDS.flatMap((id) => {
    const help = REGISTRY[id]?.help
    return help === undefined ? [] : [help]
  })
  const vocabulary = [...groups.flatMap((group) => group.vocabulary), ...LEGACY_VOCABULARY]

  // The index jumps within the page, so these are buttons: the app's route lives in the hash and
  // an `<a href="#...">` would navigate away from Help.
  const index = [
    ...groups.flatMap((group) => group.sections.map((section) => ({ id: section.id, title: section.title }))),
    { id: 'help-vocab', title: 'help.vocab.title' as const },
    ...SHELEM.sections.map((section) => ({ id: section.id, title: section.title })),
    ...BIDEL.sections.map((section) => ({ id: section.id, title: section.title })),
  ]

  return (
    <main className="help" data-testid="help">
      <div className="help__top">
        <div className="help__bar">
          <button type="button" className="help__back" onClick={onBack}>
            {t('help.back')}
          </button>
          <h1 className="help__title">{t('help.title')}</h1>
        </div>
        <nav className="help__index" aria-label={t('help.index')}>
          {index.map((item) => (
            <button
              key={item.id}
              type="button"
              className="help__index-item"
              onClick={() => document.getElementById(item.id)?.scrollIntoView({ block: 'start' })}
            >
              {t(item.title)}
            </button>
          ))}
        </nav>
      </div>

      <article className="help__article">
        {groups.map((group) => (
          <Prose key={group.id} group={group} />
        ))}

        <h2 className="help__part" id="help-vocab">
          {t('help.vocab.title')}
        </h2>
        <table className="help__vocab">
          <thead>
            <tr>
              <th scope="col">{t('help.vocab.term')}</th>
              <th scope="col">{t('help.vocab.meaning')}</th>
            </tr>
          </thead>
          <tbody>
            {vocabulary.map((row) => (
              <tr key={row.latin}>
                <td>
                  <span className="help__term">
                    {row.suit ? <SuitGlyph suit={row.suit} size={16} /> : null}
                    <span lang="fa">{row.fa}</span>
                  </span>
                  <span className="help__latin" lang="en">
                    {row.latin}
                  </span>
                </td>
                <td>{t(row.sense)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <Prose group={SHELEM} />

        <Prose group={BIDEL} />
      </article>
    </main>
  )
}
