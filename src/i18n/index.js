import { state } from '../state.js';
import { store } from '../services/storage.js';
import { $ } from '../utils/format.js';
import { toast } from '../components/toast.js';

// ---------- language / i18n ----------
// English stays the default and the "source of truth" — any key missing
// from ar/fr silently falls back to its English text rather than
// breaking. Static UI text uses [data-i18n] attributes on the element
// itself (see applyTranslations() below); dates, numbers and month
// names are intentionally left as-is in every language, since mixing
// translated month names into currency/report tables that also key off
// English three-letter abbreviations elsewhere in the app risks
// breaking those, not just relabeling them.
state.currentLang = 'en';
const LANG_KEY = 'appLanguage';
export const TRANSLATIONS = {
  en: {
    nav_menu:'Menu', nav_new_entry:'New Entry', nav_entries:'Entries', nav_recurring:'Recurring',
    nav_categories:'Categories', nav_accounts:'Accounts', nav_budgets:'Budgets', nav_calendar:'Calendar',
    nav_overview:'Overview', nav_statistics:'Statistics', nav_print_report:'Print Report',
    nav_account_group:'Account', nav_profile:'Profile', nav_bills:'Bills',
    settings_title:'⚙️ App settings', settings_language_title:'Language',
    settings_language_sub:'Choose the language the app is displayed in.',
    settings_quickadd_title:'Quick Add button', settings_quickadd_sub:'Show the floating ⚡ Quick Add button on every screen.',
    settings_darkmode_title:'Dark mode', settings_darkmode_sub:'Switch the app to a dark color theme.',
    settings_saved_device:'These are saved on this device/browser.',
    h_recurring:'🔁 Your recurring transactions', h_categories:'🏷️ Manage categories', h_accounts:'🏦 Manage accounts',
    h_bills:'🧾 Bills',
    h_overall_budget:'🎯 Overall monthly budget', h_category_budgets:'🏷️ Category budgets',
    h_calendar_tracker:'📅 Calendar & Activity Tracker', h_default_rate:'💵 Default Exchange Rate',
    h_converter:'💱 Currency Converter', h_fuel_prices:'⛽ Fuel Prices (Lebanon)',
    h_gold_fuel_calc:'🧮 Gold & Fuel Calculator', h_reminders:'🔔 Reminders', h_budgets_month:'🎯 Budgets this month',
    h_month_activities:"📅 This month's activities", h_income_vs_expenses:'⚖️ Income vs Expenses (this month)',
    h_quick_insights:'⚡ Quick insights', h_this_week:'🗓️ This week', h_recent_entries:'🕓 Recent entries',
    h_category_split:'🍩 Category split (this month)', h_top10_categories:'🏆 Top 10 categories',
    h_top_income:'💵 Top income sources', h_momentum:'🔥 Momentum', h_notable_days:'📅 Notable days (this month)',
    h_your_profile:'👤 Your profile', h_account:'🔐 Account', h_backup_restore:'📤 Backup & restore',
    type_expense:'Expense', type_income:'Income', type_salary:'Salary', type_transfer:'Transfer / Exchange'
  },
  ar: {
    nav_menu:'القائمة', nav_new_entry:'إدخال جديد', nav_entries:'المعاملات', nav_recurring:'المتكررة',
    nav_categories:'الفئات', nav_accounts:'الحسابات', nav_budgets:'الميزانيات', nav_calendar:'التقويم',
    nav_overview:'نظرة عامة', nav_statistics:'الإحصائيات', nav_print_report:'طباعة تقرير',
    nav_account_group:'الحساب', nav_profile:'الملف الشخصي', nav_bills:'الفواتير',
    settings_title:'⚙️ إعدادات التطبيق', settings_language_title:'اللغة',
    settings_language_sub:'اختر اللغة التي يظهر بها التطبيق.',
    settings_quickadd_title:'زر الإضافة السريعة', settings_quickadd_sub:'إظهار زر ⚡ الإضافة السريعة في كل شاشة.',
    settings_darkmode_title:'الوضع الداكن', settings_darkmode_sub:'التبديل إلى المظهر الداكن للتطبيق.',
    settings_saved_device:'يتم حفظ هذه الإعدادات على هذا الجهاز/المتصفح.',
    h_recurring:'🔁 معاملاتك المتكررة', h_categories:'🏷️ إدارة الفئات', h_accounts:'🏦 إدارة الحسابات',
    h_bills:'🧾 الفواتير',
    h_overall_budget:'🎯 الميزانية الشهرية الإجمالية', h_category_budgets:'🏷️ ميزانيات الفئات',
    h_calendar_tracker:'📅 التقويم ومتابعة النشاط', h_default_rate:'💵 سعر الصرف الافتراضي',
    h_converter:'💱 محوّل العملات', h_fuel_prices:'⛽ أسعار الوقود (لبنان)',
    h_gold_fuel_calc:'🧮 حاسبة الذهب والوقود', h_reminders:'🔔 التذكيرات', h_budgets_month:'🎯 ميزانيات هذا الشهر',
    h_month_activities:'📅 أنشطة هذا الشهر', h_income_vs_expenses:'⚖️ الدخل مقابل المصاريف (هذا الشهر)',
    h_quick_insights:'⚡ ملاحظات سريعة', h_this_week:'🗓️ هذا الأسبوع', h_recent_entries:'🕓 أحدث المعاملات',
    h_category_split:'🍩 توزيع الفئات (هذا الشهر)', h_top10_categories:'🏆 أعلى 10 فئات',
    h_top_income:'💵 أهم مصادر الدخل', h_momentum:'🔥 الزخم', h_notable_days:'📅 أيام بارزة (هذا الشهر)',
    h_your_profile:'👤 ملفك الشخصي', h_account:'🔐 الحساب', h_backup_restore:'📤 النسخ الاحتياطي والاستعادة',
    type_expense:'مصروف', type_income:'دخل', type_salary:'راتب', type_transfer:'تحويل / صرف عملة'
  },
  fr: {
    nav_menu:'Menu', nav_new_entry:'Nouvelle entrée', nav_entries:'Transactions', nav_recurring:'Récurrentes',
    nav_categories:'Catégories', nav_accounts:'Comptes', nav_budgets:'Budgets', nav_calendar:'Calendrier',
    nav_overview:'Aperçu', nav_statistics:'Statistiques', nav_print_report:'Imprimer un rapport',
    nav_account_group:'Compte', nav_profile:'Profil', nav_bills:'Factures',
    settings_title:'⚙️ Paramètres de l\u2019application', settings_language_title:'Langue',
    settings_language_sub:'Choisissez la langue d\u2019affichage de l\u2019application.',
    settings_quickadd_title:'Bouton Ajout rapide', settings_quickadd_sub:'Afficher le bouton flottant ⚡ Ajout rapide sur chaque écran.',
    settings_darkmode_title:'Mode sombre', settings_darkmode_sub:'Basculer l\u2019application vers un thème sombre.',
    settings_saved_device:'Ces réglages sont enregistrés sur cet appareil/navigateur.',
    h_recurring:'🔁 Vos transactions récurrentes', h_categories:'🏷️ Gérer les catégories', h_accounts:'🏦 Gérer les comptes',
    h_bills:'🧾 Factures',
    h_overall_budget:'🎯 Budget mensuel global', h_category_budgets:'🏷️ Budgets par catégorie',
    h_calendar_tracker:'📅 Calendrier et suivi d\u2019activité', h_default_rate:'💵 Taux de change par défaut',
    h_converter:'💱 Convertisseur de devises', h_fuel_prices:'⛽ Prix du carburant (Liban)',
    h_gold_fuel_calc:'🧮 Calculateur or et carburant', h_reminders:'🔔 Rappels', h_budgets_month:'🎯 Budgets de ce mois',
    h_month_activities:'📅 Activités de ce mois', h_income_vs_expenses:'⚖️ Revenus vs dépenses (ce mois)',
    h_quick_insights:'⚡ Aperçus rapides', h_this_week:'🗓️ Cette semaine', h_recent_entries:'🕓 Transactions récentes',
    h_category_split:'🍩 Répartition par catégorie (ce mois)', h_top10_categories:'🏆 Top 10 des catégories',
    h_top_income:'💵 Principales sources de revenus', h_momentum:'🔥 Tendance', h_notable_days:'📅 Jours notables (ce mois)',
    h_your_profile:'👤 Votre profil', h_account:'🔐 Compte', h_backup_restore:'📤 Sauvegarde et restauration',
    type_expense:'Dépense', type_income:'Revenu', type_salary:'Salaire', type_transfer:'Virement / Change'
  }
};
function t(key){
  const dict = TRANSLATIONS[state.currentLang] || TRANSLATIONS.en;
  return (dict && dict[key]) || TRANSLATIONS.en[key] || key;
}
// Walks every element carrying a data-i18n attribute and sets its text
// to the current language — safe to call repeatedly (e.g. after a
// language change, or after re-rendering a panel that contains tagged
// elements). Also flips text direction for Arabic; layout itself
// (flex/grid ordering) isn't mirrored, only text shaping/alignment.
export function applyTranslations(){
  document.querySelectorAll('[data-i18n]').forEach(el=>{
    el.textContent = t(el.getAttribute('data-i18n'));
  });
  document.documentElement.setAttribute('lang', state.currentLang);
  document.documentElement.setAttribute('dir', state.currentLang === 'ar' ? 'rtl' : 'ltr');
}
export async function loadLanguageSetting(){
  try{
    const res = await store.get(LANG_KEY);
    if(res && res.value){
      const parsed = JSON.parse(res.value);
      if(TRANSLATIONS[parsed.lang]) state.currentLang = parsed.lang;
    }
  }catch(e){ /* keep default 'en' already set */ }
}
export async function saveLanguageSetting(){
  try{ await store.set(LANG_KEY, JSON.stringify({lang: state.currentLang})); }catch(e){ /* best-effort only */ }
}
export function initLanguageSetting(){
  const sel = $('setting-language');
  if(!sel) return;
  sel.value = state.currentLang;
  sel.addEventListener('change', async ()=>{
    state.currentLang = sel.value;
    await saveLanguageSetting();
    applyTranslations();
    toast(state.currentLang === 'ar' ? 'تم تغيير اللغة' : state.currentLang === 'fr' ? 'Langue changée' : 'Language changed');
  });
}
