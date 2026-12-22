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

// AC-43 / AC-11: Shelem's vocabulary, spelled exactly as in the research table, until T5b adds
// its Help to the registry.
const LEGACY_VOCABULARY: ReadonlyArray<VocabularyRow> = [
  // Shelem's own words, spelled as the board spells them (AC-45).
  { fa: 'حراج', latin: 'haraj', sense: 'help.vocab.haraj' },
  { fa: 'زمین', latin: 'zamin', sense: 'help.vocab.zamin' },
  { fa: 'اعلام‌کننده', latin: 'elâm-konande', sense: 'help.vocab.declarer' },
  { fa: 'پاس', latin: 'pâs', sense: 'help.vocab.pas' },
  { fa: 'رسید / نرسید', latin: 'resid / naresid', sense: 'help.vocab.result' },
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
  // The first game's prose opens the page, the shared vocabulary table follows it, then the
  // remaining games in menu order (the last game's scoring ends the page, as help.spec asserts).
  const [intro, ...rest] = groups
  const vocabulary = [
    ...(intro === undefined ? [] : intro.vocabulary),
    ...LEGACY_VOCABULARY,
    ...rest.flatMap((group) => group.vocabulary),
  ]

  // The index jumps within the page, so these are buttons: the app's route lives in the hash and
  // an `<a href="#...">` would navigate away from Help.
  const index = [
    ...(intro === undefined
      ? []
      : intro.sections.map((section) => ({ id: section.id, title: section.title }))),
    { id: 'help-vocab', title: 'help.vocab.title' as const },
    ...SHELEM.sections.map((section) => ({ id: section.id, title: section.title })),
    ...rest.flatMap((group) =>
      group.sections.map((section) => ({ id: section.id, title: section.title })),
    ),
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
        {intro === undefined ? null : <Prose group={intro} />}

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

        {rest.map((group) => (
          <Prose key={group.id} group={group} />
        ))}
      </article>
    </main>
  )
}
