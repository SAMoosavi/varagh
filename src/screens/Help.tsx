import { SuitGlyph, type Suit } from '../cards'
import { REGISTRY, type GameHelp } from '../games/registry'
import { t, type Key } from '../i18n'
import { useLocale } from '../i18n/useLocale'

export interface HelpProps {
  /** AC-42/44: the caller owns the origin, so Back can return to the menu or the pause sheet. */
  onBack: () => void
}

interface ProseSection {
  id: string
  title: Key
  body: Key
}

interface ProseGroup {
  /** Index label; the same string the section heading shows. */
  id: string
  title: Key
  sections: ReadonlyArray<ProseSection>
}

interface VocabularyRow {
  /** Persian term and Latin gloss carry no translation; only the sense column is localised. */
  fa: string
  latin: string
  suit?: Suit
  sense: Key
}

// research/card-games-rules.md, "Hokm — 4 players, 2 fixed partnerships": every sentence in the
// dictionary bodies maps to a line of that section, in order.
const HOKM: ProseGroup = {
  id: 'help-hokm',
  title: 'help.hokm.title',
  sections: [
    { id: 'help-deal', title: 'help.deal.title', body: 'help.deal.body' },
    { id: 'help-trump', title: 'help.trump.title', body: 'help.trump.body' },
    { id: 'help-play', title: 'help.play.title', body: 'help.play.body' },
    { id: 'help-score', title: 'help.score.title', body: 'help.score.body' },
    { id: 'help-rotation', title: 'help.rotation.title', body: 'help.rotation.body' },
  ],
}

// specs/bidel/help-copy.md: the third game, in Shelem's shape — deal, play, scoring (AC-19).
const BIDEL: ProseGroup = {
  id: 'help-bidel',
  title: 'help.bidel.title',
  sections: [
    { id: 'help-bidel-deal', title: 'help.bidel.deal.title', body: 'help.bidel.deal.body' },
    { id: 'help-bidel-play', title: 'help.bidel.play.title', body: 'help.bidel.play.body' },
    { id: 'help-bidel-score', title: 'help.bidel.score.title', body: 'help.bidel.score.body' },
  ],
}

// AC-43 / AC-11: the researched vocabulary, spelled exactly as in the research table.
const HOKM_VOCABULARY: ReadonlyArray<VocabularyRow> = [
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
]

// Bidel's own words, as the board spells them (AC-19). The terms are the copy's; the senses are
// this task's own prose, because specs/bidel/help-copy.md gives the five terms and no meanings.
const BIDEL_VOCABULARY: ReadonlyArray<VocabularyRow> = [
  { fa: 'بی‌دل', latin: 'Bidel', sense: 'help.vocab.bidel' },
  { fa: 'بی‌بی پیک', latin: 'queen of spades', sense: 'help.vocab.queenOfSpades' },
  { fa: 'دل شکستن', latin: 'hearts broken', sense: 'help.vocab.heartsBroken' },
  { fa: 'پاس', latin: 'pass', sense: 'help.vocab.pass' },
  { fa: 'شلیک', latin: 'shoot the moon', sense: 'help.vocab.shootMoon' },
]

// AC-13: an extracted game's Help section and words come from its registry entry; Hokm and Bidel
// stay here until their own extraction. The index and the table keep the same reading order.
const registeredHelp = Object.values(REGISTRY).map((entry) => entry.help)

const groupOf = (help: GameHelp): ProseGroup => ({
  id: help.id,
  title: help.title as Key,
  sections: help.sections.map((section) => ({
    id: section.id,
    title: section.title as Key,
    body: section.body as Key,
  })),
})

const REGISTERED_GROUPS: ReadonlyArray<ProseGroup> = registeredHelp.map(groupOf)

const VOCABULARY: ReadonlyArray<VocabularyRow> = [
  ...HOKM_VOCABULARY,
  ...registeredHelp.flatMap((help) =>
    help.vocabulary.map((row) => ({ ...row, sense: row.sense as Key })),
  ),
  ...BIDEL_VOCABULARY,
]

function Prose({ group }: { group: ProseGroup }) {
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

  // The index jumps within the page, so these are buttons: the app's route lives in the hash and
  // an `<a href="#...">` would navigate away from Help.
  const index = [
    ...HOKM.sections.map((section) => ({ id: section.id, title: section.title })),
    { id: 'help-vocab', title: 'help.vocab.title' as const },
    ...REGISTERED_GROUPS.flatMap((group) =>
      group.sections.map((section) => ({ id: section.id, title: section.title })),
    ),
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
        <Prose group={HOKM} />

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
            {VOCABULARY.map((row) => (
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

        {REGISTERED_GROUPS.map((group) => (
          <Prose key={group.id} group={group} />
        ))}

        <Prose group={BIDEL} />
      </article>
    </main>
  )
}
