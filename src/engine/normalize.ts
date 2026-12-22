/**
 * Texte tel que les règles le lisent. Un numéro collé depuis Word, un PDF ou un
 * espace bancaire contient souvent des espaces insécables, des tirets
 * typographiques ou des caractères invisibles : à l'écran rien ne change, mais
 * les règles ne le reconnaissaient plus et il partait en clair.
 */
export type NormalizedText = {
  text: string;
  /** Convertit une plage du texte normalisé en plage du texte d'origine. */
  toOriginal: (start: number, end: number) => { start: number; end: number };
};

// Invisibles (\p{Cf} : espace sans chasse, trait d'union conditionnel…), espaces Unicode,
// tirets assimilables à « - », formes pleine chasse (« ＠ »), lettres suivies d'accents combinants.
const UNUSUAL = /\p{Cf}|[^\P{Zs} ]|[\u2010-\u2013\u2212]|[\uFF01-\uFF5E]|[^\p{M}\p{Cf}]\p{M}+/gu;

function canonical(piece: string): string {
  if (/^\p{Cf}$/u.test(piece)) return "";
  if (/^\p{Zs}$/u.test(piece)) return " ";
  if (/^[\u2010-\u2013\u2212]$/.test(piece)) return "-";
  if (/^[\uFF01-\uFF5E]$/.test(piece)) return String.fromCharCode(piece.charCodeAt(0) - 0xfee0);
  return piece.normalize("NFC");
}

/** Même transformation, sans les positions : sert à comparer deux écritures d'une valeur. */
export function canonicalText(text: string): string {
  return text.replace(UNUSUAL, canonical);
}

export function normalizeForDetection(text: string): NormalizedText {
  let output = "";
  let cursor = 0;
  // Pour chaque unité du texte normalisé : début et fin de ce qu'elle remplace dans l'original.
  const starts: number[] = [];
  const ends: number[] = [];

  const copy = (until: number) => {
    for (; cursor < until; cursor += 1) {
      output += text[cursor];
      starts.push(cursor);
      ends.push(cursor + 1);
    }
  };

  for (const match of text.matchAll(UNUSUAL)) {
    copy(match.index);
    const end = match.index + match[0].length;
    for (const unit of canonical(match[0])) {
      for (let index = 0; index < unit.length; index += 1) {
        output += unit[index];
        starts.push(match.index);
        ends.push(end);
      }
    }
    cursor = end;
  }
  if (cursor === 0) return { text, toOriginal: (start, end) => ({ start, end }) };
  copy(text.length);

  return {
    text: output,
    toOriginal: (start, end) => ({ start: starts[start], end: ends[end - 1] }),
  };
}
