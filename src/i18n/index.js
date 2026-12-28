import { state } from '../state.js';
import { store } from '../services/storage.js';
import { $ } from '../utils/format.js';
import { toast } from '../components/toast.js';
import { createTranslator } from './translate.js';

/* The pages and messages are written in English. When another language is
   chosen, the text on the page is translated in place, and text added later
   is translated as it appears. Only what is shown changes: saved data stays
   as the user typed it, anything inside translate="no" is left alone, and in a
   data-saved element only the names the site starts with are translated. */

const LANG_KEY = 'appLanguage';
const DEVICE_KEY = 'tda_language'; // lets the sign-in page open in the last language used here
const DICTIONARIES = {
  ar: () => import('./ar.js'),
  fr: () => import('./fr.js'),
};
export const isLanguage = (lang) => lang === 'en' || Object.hasOwn(DICTIONARIES, lang);

// data-l is a column name that narrow tables show through CSS. Never list an
// attribute here that code reads: it would get the translated word.
const ATTRIBUTES = ['placeholder', 'title', 'aria-label', 'alt', 'label', 'data-l'];
const SKIP = 'script, style, textarea, code, [translate="no"]';
const OBSERVE = { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES };

state.currentLang = 'en';
let shown = 'en';
let translator = null;
let observer = null;
const translators = {};
const originals = new WeakMap(); // text node or element -> English text and what replaced it
const englishOf = new Map(); // translated text -> English, for text the code copied from the page

function translateValue(record, value, write, isName){
  const english = record.en !== undefined && value === record.out ? record.en : englishOf.get(value) ?? value;
  const out = translator ? translator[isName ? 'translateName' : 'translate'](english) : english;
  record.en = english; record.out = out;
  if(out !== english) englishOf.set(out, english);
  if(out !== value) write(out);
}
function translateText(node){
  if(!/\p{L}|[-−+]\d|[$%]/u.test(node.data)) return;
  const parent = node.parentElement;
  if(!parent || parent.closest(SKIP)) return;
  // An option without a value attribute uses its text as its value.
  if(parent.tagName === 'OPTION' && !parent.hasAttribute('value')) parent.setAttribute('value', parent.text);
  let record = originals.get(node);
  if(!record) originals.set(node, record = {});
  translateValue(record, node.data, (out) => { node.data = out; }, parent.hasAttribute('data-saved'));
}
function translateAttribute(el, name){
  const value = el.getAttribute(name);
  if(!value || el.closest('[translate="no"]')) return;
  let records = originals.get(el);
  if(!records) originals.set(el, records = {});
  translateValue(records[name] ??= {}, value, (out) => el.setAttribute(name, out));
}
const attributeSelector = ATTRIBUTES.map(name => `[${name}]`).join(',');

/* Translates one part of the page at once. Only needed before measuring it. */
export function translateTree(root){
  if(!translator && shown === 'en') return;
  if(root.nodeType === Node.TEXT_NODE){ translateText(root); return; }
  if(root.nodeType !== Node.ELEMENT_NODE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while(walker.nextNode()) translateText(walker.currentNode);
  for(const el of [root, ...root.querySelectorAll(attributeSelector)]){
    for(const name of ATTRIBUTES) if(el.hasAttribute(name)) translateAttribute(el, name);
  }
}
function onMutations(mutations){
  for(const m of mutations){
    if(m.type === 'childList') m.addedNodes.forEach(translateTree);
    else if(m.type === 'characterData') translateText(m.target);
    else translateAttribute(m.target, m.attributeName);
  }
}

/* For text drawn where the page observer cannot see it. */
export const translate = (text) => translator ? translator.translate(text) : text;

/* Shows the page in state.currentLang. */
export async function applyTranslations(){
  const lang = state.currentLang;
  if(lang !== 'en' && !translators[lang]){
    try{
      const dictionary = await DICTIONARIES[lang]();
      translators[lang] = createTranslator(dictionary, { rtl: lang === 'ar' });
    }catch(e){
      console.error('Could not load the language', e);
      return;
    }
  }
  if(state.currentLang !== lang) return; // changed again while loading
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  try{ localStorage.setItem(DEVICE_KEY, lang); }catch{ /* private browsing */ }
  if(lang === shown) return;
  translator = translators[lang] || null;
  translateTree(document.body);
  shown = lang;
  observer ??= new MutationObserver(onMutations);
  if(translator) observer.observe(document.body, OBSERVE);
  else observer.disconnect();
}

/* The language last used on this device, for the sign-in page. */
export function applyDeviceLanguage(){
  try{
    const lang = localStorage.getItem(DEVICE_KEY);
    if(isLanguage(lang)) state.currentLang = lang;
  }catch{ /* private browsing */ }
  return applyTranslations();
}
export async function loadLanguageSetting(){
  try{
    const res = await store.get(LANG_KEY);
    if(res && res.value){
      const parsed = JSON.parse(res.value);
      if(isLanguage(parsed.lang)) state.currentLang = parsed.lang;
    }
  }catch{ /* keeps the current language */ }
}
export async function saveLanguageSetting(){
  try{ return !!(await store.set(LANG_KEY, JSON.stringify({lang: state.currentLang}))); }catch{ return false; }
}
/* Marks the chosen language on Settings. */
export function showLanguageChoice(){
  for(const button of $('setting-language').children){
    const chosen = button.dataset.lang === state.currentLang;
    button.classList.toggle('on', chosen);
    button.setAttribute('aria-pressed', String(chosen));
  }
}
export function initLanguageSetting(){
  showLanguageChoice();
  $('setting-language').addEventListener('click', async (event)=>{
    const lang = event.target.closest('button')?.dataset.lang;
    if(!lang || lang === state.currentLang) return;
    state.currentLang = lang;
    showLanguageChoice();
    await saveLanguageSetting();
    await applyTranslations();
    document.dispatchEvent(new Event('tda:language'));
    toast('Language changed');
  });
}
