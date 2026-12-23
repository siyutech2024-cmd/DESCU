/**
 * New or used, as the seller says: the field of the listing when it has one, else plain words in its Spanish text
 * ("Nuevo en caja", "Sin usar", "En buen estado"). null: nobody said. Nothing is written to the listing.
 */
export type Condition = 'new' | 'used';

export interface Worded { condition?: string | null; title?: string | null; title_es?: string | null; description?: string | null; description_es?: string | null }

const fold = (s: string): string => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** "Nuevo" that is part of a name or of another saying. */
const ANOTHER_NEW = /\b(?:de|ano) nuevo\b|\bnuev[oa] (?:leon|laredo|mexico|york|generacion|version|linea|coleccion|era|diseno|modelo)\b/g;
const LIKE_NEW = /\b(?:como|casi|parecen?(?: ser)?|semi|practicamente) ?nuev[oa]s?\b/;
const NEW = /\bnuev[oa]s?\b|\b(?:nunca|no) (?:se )?(?:ha |han |fue |fueron )?(?:sido )?(?:usad|abiert|utilizad)[oa]s?\b|\bsin (?:usar|uso|abrir|estrenar)\b/;
const USED = /\busad[oa]s?\b|\b(?:buen|excelente|perfecto)(?:a|as|os|s)? (?:estado|condicion(?:es)?)\b|\bpoco uso\b|\bdesgaste\b|\bsegunda mano\b/;

export const conditionOf = (l: Worded): Condition | null => {
    if (l.condition) return l.condition === 'new' ? 'new' : 'used';
    const text = fold(`${l.title_es || l.title || ''}. ${l.description_es || l.description || ''}`).replace(ANOTHER_NEW, ' ');
    return LIKE_NEW.test(text) ? 'used' : NEW.test(text) ? 'new' : USED.test(text) ? 'used' : null;
};
