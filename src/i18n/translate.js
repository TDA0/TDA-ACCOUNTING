/* Turns the English text the pages are written in into Arabic or French.

   The dictionaries (ar.js, fr.js) are keyed by the English text itself.
   A key may hold {} for a changing part such as a number, a name or an
   amount: '{} days selected'. The translation places them in order, or by
   number with {1} {2}. */

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const WEEKDAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const M = MONTHS.map(m => m === 'May' ? m : `${m}|${m.slice(0,3)}`).join('|');
const W = WEEKDAYS.map(d => `${d}|${d.slice(0,3)}`).join('|');
const FULL_DATE = new RegExp(`\\b(?:(${W}),? )?(${M}) (\\d{1,2})(?:, (\\d{4}))?\\b(?!:)`, 'g');
const DATE_WORD = new RegExp(`\\b(${M}|${W}|AM|PM)\\b`, 'g');
const DATE_AT_TIME = /(\d{4}) at (?=\d)/g;
// Text that is the same in every language.
const SAME_EVERYWHERE = /\b(?:LBP|USD|PDF|CSV|A4|TDA|JSON|Excel|ID|[KLg])\b/g;
// What a {} may hold when the words around it are too few to be sure of the match.
const PLAIN_PART = `((?:[^A-Za-z]|LBP|USD|\\b(?:${M}|${W})\\b)+?)`;
const SEPARATORS = [' | ', ' · ', ' — ', ' – '];
// Amounts, percentages and dates in digits: read left to right in every language.
const AMOUNT = /\d[\d,]*–\d[\d,]* LBP|1 USD = [\d,]+ LBP|1\$ = [\d,]+(?: LBP)?|\d{4}-\d{2}(?:-\d{2})?|(?<![\d-])[-−+]?(?:\$[\d,]+(?:\.\d+)?|\d[\d,]*(?:\.\d+)?(?:%(?: USD| LBP)?| LBP(?:\/[$L])?))|(?<![\d-])[-−+]\d[\d,]*(?:\.\d+)?(?:[KMB]\b)?/g;

const hasWords = (s) => s.includes('e.g.') || /[A-Za-z]{2}/.test(s.replace(SAME_EVERYWHERE, ''));
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function createTranslator({ names, phrases, dates }, { rtl = false } = {}){
  const exact = new Map([...Object.entries(names), ...Object.entries(phrases)]);
  const patterns = Object.entries(phrases)
    .filter(([key]) => key.includes('{}'))
    .sort((a, b) => b[0].replaceAll('{}', '').length - a[0].replaceAll('{}', '').length)
    .map(([key, value]) => {
      const loose = !key.startsWith('{}') || key.replace(/[^A-Za-z]/g, '').length > 10 || key.endsWith('.'); // a whole sentence is sure enough
      const re = new RegExp('^' + key.split('{}').map(escapeRe).join(loose ? '(.+?)' : PLAIN_PART) + '$', 's');
      return { re, value, joined: SEPARATORS.some(separator => key.includes(separator)) };
    });
  const cache = new Map();

  const dateWord = (word) => dates[word] || word;
  function translateDates(s){
    return s
      .replace(DATE_AT_TIME, '$1, ')
      .replace(FULL_DATE, (_, weekday, month, day, year) =>
        [weekday && dateWord(weekday), day, dateWord(month), year].filter(Boolean).join(' '))
      .replace(DATE_WORD, (word) => dateWord(word));
  }
  // The changing part of a pattern: a default name, a date, or left as typed.
  function part(s){
    if(Object.hasOwn(names, s)) return names[s];
    return isDateOnly(s) ? translateDates(s) : s;
  }
  function isDateOnly(s){ return !hasWords(s.replace(DATE_AT_TIME, '$1, ').replace(DATE_WORD, '')); }

  function lookup(s){
    if(exact.has(s)) return exact.get(s);
    if(!hasWords(s)) return s;
    if(isDateOnly(s)) return translateDates(s);
    const counted = /^(.+) (\(\d[\d,]*\))$/.exec(s);
    if(counted && exact.has(counted[1])) return `${exact.get(counted[1])} ${counted[2]}`;
    const isList = SEPARATORS.some(separator => s.includes(separator));
    const whole = s.includes(' | ') ? null : fromPattern(s, isList ? patterns.filter(p => p.joined) : patterns);
    if(whole !== null) return whole;
    const edge = /^([≈·+(:,–—→-]+\s*)?(.*?)(\s*[:.,…)·–—]+)?$/s.exec(s);
    if(edge && (edge[1] || edge[3])){
      const inner = lookup(edge[2]);
      if(inner !== null) return (edge[1] || '') + inner + (rtl ? (edge[3] || '').replace(',', '،') : edge[3] || '');
    }
    for(const separator of SEPARATORS){
      if(!s.includes(separator)) continue;
      const pieces = s.split(separator).map(piece => ({ piece, out: lookup(piece.trim()) }));
      if(pieces.some(p => p.out !== null && p.out !== p.piece)) return pieces.map(p => p.out ?? p.piece).join(separator);
    }
    return isList ? fromPattern(s, patterns) : null;
  }
  function fromPattern(s, list){
    for(const { re, value } of list){
      const found = re.exec(s);
      if(!found) continue;
      let next = 0;
      return value.replace(/\{(\d?)\}/g, (_, n) => part(found[n ? +n : ++next] ?? ''));
    }
    return null;
  }

  // Keeps "-$150.00" readable inside right-to-left text.
  const isolateAmounts = (s) => rtl ? s.replace(AMOUNT, (amount) => `\u2066${amount}\u2069`) : s;

  function translate(text){
    const clean = text.replace(/\s+/g, ' ').trim();
    if(!clean) return text;
    if(!cache.has(clean)){
      const out = lookup(clean);
      if(cache.size > 5000) cache.clear();
      cache.set(clean, isolateAmounts(out ?? clean));
    }
    const lead = /^\s*/.exec(text)[0] && ' ', trail = /\s*$/.exec(text)[0] && ' ';
    return lead + cache.get(clean) + trail;
  }
  // Text the user can choose, such as a category: translated only when it is
  // one of the names the site starts with.
  function translateName(text){
    return text.split(/( → | & )/).map(piece => {
      const found = /^(\s*[^\p{L}\s]*\s*)(.*?)( \((?:USD|LBP)\))?(\s*)$/su.exec(piece);
      return found && Object.hasOwn(names, found[2]) ? found[1] + names[found[2]] + (found[3] || '') + found[4] : piece;
    }).join('');
  }
  return { translate, translateName };
}
