import type { GameUI } from '../registry'
import { Board } from './Board'
import { End } from './End'
import { announcementOf } from './announce'
import { help } from './help'
import { shelemEn, shelemFa } from './i18n'

/** Shelem's one registry entry (plan D6, AC-3): the shell reaches every surface through this. */
export const shelem = {
  Board,
  End,
  announce: announcementOf,
  help,
  i18n: { en: shelemEn, fa: shelemFa },
} satisfies GameUI
