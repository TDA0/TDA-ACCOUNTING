// The picture of a category, chosen by words in its name in English, French or Arabic.
// A name that matches nothing shows its first letter instead.
import { icon } from '../../icons/icons.js';
import { escapeHtml } from '../../utils/amount-input.js';

const words = (latin, arabic) => new RegExp(`\\b(?:${latin})|${arabic}`, 'iu');
// The first match wins, so the narrower words stand first.
const PICTURES = [
  ['phone', words('mobile|phone|recharge|telephone|cell', 'هاتف|موبايل|جوال|تشريج')],
  ['wifi', words('internet|wi-?fi|network', 'انترنت|إنترنت')],
  ['fuel', words('fuel|gasoline|petrol|benzin|essence|carburant|diesel', 'بنزين|وقود|محروقات')],
  ['drop', words('water|eau\\b', 'مياه|ماء')],
  ['cup', words('coffee|cafe|drink|boisson', 'قهوة|مقهى|مشروب')],
  ['food', words('food|grocer|restaurant|meal|lunch|dinner|snack|supermarket|nourriture|courses|repas|aliment|epicerie', 'طعام|أكل|مطعم|بقالة|سوبرماركت')],
  ['car', words('transport|car\\b|cars\\b|taxi|bus\\b|parking|uber|voiture|garage', 'نقل|سيارة|تاكسي|مواصلات')],
  ['home', words('rent\\b|home|house|mortgage|loyer|maison|logement|furniture|meuble', 'إيجار|ايجار|منزل|بيت|أثاث')],
  ['live', words('utilit|electric|generator|power|energ|services publics|generateur', 'خدمات|كهرباء|مولد|اشتراك مولد')],
  ['health', words('health|doctor|medic|pharma|hospital|dent|sante|medecin|hopital', 'صحة|طبيب|دواء|صيدلية|مستشفى')],
  ['shirt', words('cloth|shoes|fashion|vetement|chaussure', 'ملابس|ثياب|أحذية')],
  ['bag', words('shop|achat|amazon', 'تسوق|مشتريات')],
  ['ticket', words('entertain|cinema|movie|game|music|concert|loisir|divertis|jeux|film|netflix|fun\\b', 'ترفيه|سينما|ألعاب|العاب')],
  ['book', words('educat|school|universit|course|book|tuition|study|ecole|etude|livre|formation', 'تعليم|مدرسة|جامعة|كتب|دراسة')],
  ['suitcase', words('travel|trip|holiday|vacation|hotel|flight|voyage|vacances|vol\\b', 'سفر|رحلة|فندق')],
  ['gym', words('gym|sport|fitness|musculation', 'رياضة|نادي')],
  ['paw', words('pet\\b|pets\\b|cat\\b|dog\\b|animal|animaux|chien|chat\\b', 'حيوان|قطة|كلب')],
  ['heart', words('charit|donat|zakat|church|mosque|wedding|love|don\\b|dons\\b|mariage', 'تبرع|زكاة|صدقة|زفاف')],
  ['people', words('famil|kids|child|baby|parent|friend|enfant|bebe|ami', 'عائلة|أهل|أطفال|اولاد|أولاد')],
  ['gift', words('gift|present|birthday|cadeau|anniversaire', 'هدية|هدايا')],
  ['shield', words('insur|assurance', 'تأمين')],
  ['bills', words('tax|bill|impot|taxe|facture', 'ضريبة|ضرائب|فاتورة|فواتير')],
  ['settings', words('repair|maintenance|tool|reparation|entretien|outil', 'تصليح|صيانة')],
  ['recurring', words('subscri|abonnement', 'اشتراك')],
  ['growth', words('invest|stock|dividend|interest|crypto|placement|interet', 'استثمار|أسهم|أرباح|فوائد')],
  ['laptop', words('freelanc|computer|software|online|ordinateur|informatique', 'عمل حر|كمبيوتر|حاسوب')],
  ['work', words('business|work|office|job|company|affaires|travail|bureau|entreprise', 'أعمال|عمل|شركة|مكتب')],
  ['cash', words('salar|wage|bonus|cash|loan|debt|salaire|prime|pret|dette', 'راتب|معاش|نقد|قرض|دين')],
  ['exchange', words('fee|commission|frais', 'رسوم|عمولة')],
  ['categories', words('other|misc|autre|divers', 'أخرى|اخرى|متفرقات')],
];

/* "Santé" is found as "sante". Arabic letters keep their marks. */
const plain = (name) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');

export function categoryPicture(name) {
  const found = PICTURES.find(([, pattern]) => pattern.test(plain(name)));
  if (found) return icon(found[0]);
  const [first = ''] = new Intl.Segmenter().segment(name.trim());
  return `<span class="cat-letter" translate="no">${escapeHtml((first.segment ?? '').toUpperCase())}</span>`;
}
