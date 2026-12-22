// Merged dictionaries (plan D6): the shared shell strings plus each game's partial from
// `src/games/<id>/i18n.ts`. Pure module, so tests and scripts can read the full key set without
// `index.ts`'s storage/document side effects. `fa` is typed against the merged `en`, so a missing
// key in either language fails `pnpm build`; a duplicate key would silently shadow, so the merge
// picks the game partial last and the i18n unit test compares the key sets at runtime.
import { en as sharedEn } from './en'
import { fa as sharedFa } from './fa'
import { en as bidelEn, fa as bidelFa } from '../games/bidel/i18n'
import { en as hokmEn, fa as hokmFa } from '../games/hokm/i18n'
import { en as shelemEn, fa as shelemFa } from '../games/shelem/i18n'
import { en as pasurEn, fa as pasurFa } from '../games/pasur/i18n'

export const en = { ...sharedEn, ...bidelEn, ...hokmEn, ...shelemEn, ...pasurEn }
export const fa: Record<keyof typeof en, string> = { ...sharedFa, ...bidelFa, ...hokmFa, ...shelemFa, ...pasurFa }

export type Dict = typeof en
export type Key = keyof Dict
