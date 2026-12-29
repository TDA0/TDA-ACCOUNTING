import { state } from './state.js';
import { isSupabaseConfigured, supabaseClient } from './config.js';
import { activeOwner, failedLoads } from './services/storage.js';
import { $, todayISO } from './utils/format.js';
import { loadExchangeRateSetting } from './domain/exchange-rate.js';
import { applyTranslations, initLanguageSetting, loadLanguageSetting } from './i18n/index.js';
import { initDefaultRateCard } from './pages/overview/default-rate.js';
import { initConverter, renderConverter } from './pages/overview/converter.js';
import { initLiveRateKpi } from './pages/overview/live-rate.js';
import { initGoldKpi } from './pages/overview/gold-price.js';
import { initCryptoRates } from './pages/overview/crypto-rates.js';
import { initCryptoCalculator } from './pages/overview/crypto-calculator.js';
import { initFuelPricesCard, loadFuelPricesSetting, loadFuelSourcePref, renderFuelKpis } from './pages/overview/fuel-prices.js';
import { initGoldFuelCalculator } from './pages/overview/gold-fuel-calculator.js';
import { formatAmountValue } from './utils/amount-input.js';
import { busyLoading, toast } from './components/toast.js';
import { finishOpening, leaveScreen, showProgress, startOpening } from './components/loading.js';
import { loadAccounts, loadBills, loadBudgets, loadCategories, loadDismissedReminders, loadEntries, loadInboxNotifications, loadReadNotificationIds, loadRecurring, loadReminderPrefs } from './services/records.js';
import { loadActivityRecords, loadActivityTypes } from './domain/activities.js';
import { loadBirthdays } from './domain/birthdays.js';
import { renderBills } from './pages/bills/bills.js';
import { renderBudgets } from './pages/budgets/budgets.js';
import { renderReminders } from './pages/overview/reminders.js';
import { loadProfile } from './pages/profile/profile-data.js';
import { showOnboardingModal } from './pages/onboarding/onboarding.js';
import { renderReceiptField } from './pages/entry/receipts.js';
import { startPresenceTracking } from './services/presence.js';
import { admImpBanner, endViewAs, switchingAccount } from './pages/admin/view-as-banner.js';
import { renderNotifyBell } from './notifications/bell.js';
import { renderNotifications, startNotifPoll } from './notifications/inbox.js';
import { populateAccountsSelect, populateCategories } from './pages/entry/entry-form.js';
import { renderList } from './pages/entries/entries.js';
import { renderRecurringList } from './pages/recurring/recurring.js';
import { renderCalendar } from './pages/stats/calendar-overview.js';
import { renderOverview } from './pages/overview/overview.js';
import { renderFooterStats } from './layout/footer.js';
import { loadHolidayApiSettings } from './pages/calendar/holidays.js';
import { waitForLoadRetry } from './pages/report/preview.js';
import { renderOpenPage } from './layout/navigation.js';
import { startNewDayWatch } from './layout/new-day.js';
import { refreshGreeting } from './layout/greeting.js';
import { initAppSettings } from './layout/display-settings.js';
import { useSignInLink } from './services/sign-in-link.js';
import { checkIfIAmBanned, isLockedOut, startSelfBanWatch } from './services/ban-watch.js';
import { renderProfile } from './pages/profile/profile.js';
import { openChangePasswordModal, setAuthTab } from './pages/auth/auth.js';
import { closeCodeScreen, passSecondStep } from './pages/auth/code-screen.js';
import { closeLockScreen, passPin } from './pages/auth/lock-screen.js';
import { startAutoLock } from './services/auto-lock.js';
import { renderPinCard } from './pages/settings/pin-card.js';
import { checkAdminAccess } from './pages/admin/admin-access.js';
import { resetBillForm } from './pages/bills/bill-form.js';
import { renderTracker } from './pages/calendar/tracker.js';
import { populateRecAccountSelect, populateRecCategorySelect } from './pages/recurring/recurring-form.js';
import { addStartingAccounts } from './services/starting-accounts.js';
import { showReportSettings } from './pages/report/report-controls.js';
import { processRecurringTransactions } from './services/run-recurring.js';

// ---------- init ----------
async function init(){
  $('f-date').value = todayISO();
  const now = new Date();
  $('rep-month').value = todayISO().slice(0,7);
  $('rep-year').value = now.getFullYear();
  $('rep-multi-year').value = now.getFullYear();
  showReportSettings();
  $('stats-day').value = todayISO();
  $('stats-month').value = todayISO().slice(0,7);
  $('stats-year').value = now.getFullYear();
  $('rec-start').value = todayISO();
  renderReceiptField();
  busyLoading();
  startOpening();
  document.documentElement.classList.add('is-loading');
  for(;;){
    failedLoads.clear();
    const loads = [loadEntries(), loadCategories(), loadProfile(), loadAccounts(), loadBudgets(), loadRecurring(), loadBills(), loadExchangeRateSetting(), loadReminderPrefs(), loadDismissedReminders(), loadReadNotificationIds(), loadInboxNotifications(), loadActivityTypes(), loadActivityRecords(), loadBirthdays(), loadFuelPricesSetting(), loadFuelSourcePref(), loadLanguageSetting(), loadHolidayApiSettings()];
    let loaded = 0;
    showProgress(0, loads.length);
    await Promise.all(loads.map(load => load.then(()=> showProgress(++loaded, loads.length))));
    if(!failedLoads.size) break;
    await finishOpening();
    await waitForLoadRetry();
    startOpening();
    busyLoading();
  }
  document.documentElement.classList.remove('is-loading');
  applyTranslations();
  initLanguageSetting();
  $('f-rate').value = formatAmountValue(String(state.currentExchangeRate));
  initConverter();
  renderConverter();
  initDefaultRateCard();
  initLiveRateKpi();
  initGoldKpi();
  initCryptoCalculator();
  initCryptoRates();
  initFuelPricesCard();
  initGoldFuelCalculator();
  renderFuelKpis();
  await addStartingAccounts();
  await processRecurringTransactions();
  $('save-indicator').textContent = 'All changes saved';
  $('save-dot').classList.remove('busy');
  populateCategories();
  populateAccountsSelect();
  populateRecCategorySelect();
  populateRecAccountSelect();
  renderList();
  renderOverview();
  renderBudgets();
  renderRecurringList();
  resetBillForm();
  renderBills();
  renderProfile();
  renderCalendar();
  renderTracker();
  checkAdminAccess();
  startPresenceTracking();
  renderNotifyBell();
  renderReminders();
  renderNotifications();
  startNotifPoll();
  initAppSettings();
  startSelfBanWatch();
  startNewDayWatch();
  renderPinCard();
  renderFooterStats();
  refreshGreeting();
  renderOpenPage();
  // Required for every new profile — a brand-new signup, a first login
  // right after confirming email, or a first-time "Skip" into local-only
  // mode all land here with no profile record saved yet. Shown last, on
  // top of the fully-rendered app, so there's nothing left uninitialized
  // underneath it.
  if(!state.hasSavedProfile) showOnboardingModal();
}

/* From the sign-in page to the coin, without the empty page in between. Data on this
   device is there at once, so then the sign-in page only fades. */
function leaveSignIn(){
  const onDevice = !state.currentUser;
  leaveScreen($('auth-screen'), { fades: onDevice });
  if(!document.documentElement.dataset.opening) window.scrollTo({ top: 0, behavior: 'instant' });
  startOpening(onDevice ? 'later' : 'now');
}

// The page only ever holds one account's data. Coming in as someone else
// starts from a fresh page, so nothing in memory or on screen carries over.
export function enterApp(){
  const alreadyStarted = state.appOwner !== null;
  if(alreadyStarted && activeOwner() !== state.appOwner){ location.reload(); return; }
  if(!alreadyStarted) leaveSignIn();
  $('auth-screen').style.display = 'none';
  $('main-app').style.display = 'block';
  if(alreadyStarted) return;
  state.appOwner = activeOwner();
  startAutoLock();
  init().finally(finishOpening);
  admImpBanner();
}

const SIGNED_OUT_FLAG = 'tda_signed_out';
async function bootstrap(){
  if(isSupabaseConfigured && supabaseClient){
    supabaseClient.auth.onAuthStateChange((event, session)=>{
      const cloudAppRunning = state.appOwner !== null && state.appOwner !== 'local';
      // Another tab of this browser signed in to a different account.
      if(cloudAppRunning && !switchingAccount && session && session.user && session.user.id !== state.appOwner){
        location.reload();
        return;
      }
      // Fires when this tab's session becomes invalid — either because
      // someone here clicked "Sign out", or because an admin force-
      // signed-out / banned this account and Supabase's client detected
      // the revoked session on its next token refresh. Previously
      // nothing listened for this, so a kicked user's tab just sat on
      // the app with a dead session until they manually reloaded. Now
      // it drops them straight back to the login screen.
      if(event === 'SIGNED_OUT'){
        if(isLockedOut) return; // the ban lock screen manages its own UI
        state.currentUser = null;
        document.querySelectorAll('.modal-overlay.open').forEach(m=> m.classList.remove('open'));
        if(state.selfBanWatchTimer){ clearInterval(state.selfBanWatchTimer); state.selfBanWatchTimer = null; }
        if(state.onlineChannel){ try{ state.onlineChannel.unsubscribe(); }catch(e){} state.onlineChannel = null; }
        $('main-app').style.display = 'none';
        $('banned-lock-screen').style.display = 'none';
        closeCodeScreen();
        closeLockScreen();
        $('auth-screen').style.display = 'grid';
        setAuthTab('login');
        // Reload to drop this account's data from the page before anyone
        // else can log in. "Return to admin" does its own reload.
        if(cloudAppRunning && !switchingAccount){
          try{ sessionStorage.setItem(SIGNED_OUT_FLAG, '1'); }catch(e){}
          location.reload();
          return;
        }
        toast('You were signed out');
      }
    });
    const choosePassword = await useSignInLink();
    const { data } = await supabaseClient.auth.getSession();
    if(data && data.session && data.session.user){
      state.currentUser = data.session.user;
      // getSession() only reads the locally cached token — it doesn't
      // touch the network, so a session banned since it was cached would
      // still look valid here. Force one real check before letting a
      // restored session into the app.
      const banned = await checkIfIAmBanned();
      if(!banned && state.currentUser && await passSecondStep(state.currentUser) && (choosePassword || await passPin())){ // signed out during the check: stay on the login screen
        enterApp();
        if(choosePassword) openChangePasswordModal(true);
      }
      return;
    }
    // Nobody is signed in, so an admin's session must not wait in this tab for the next person.
    endViewAs();
    if(sessionStorage.getItem(SIGNED_OUT_FLAG)) toast('You were signed out');
    sessionStorage.removeItem(SIGNED_OUT_FLAG);
  } else {
    $('auth-config-note').style.display = 'block';
  }
  // no session — show the auth screen and wait for login/signup/skip
}

export function setupApp() {
  // Nobody came in: uncover the sign-in page or the ban notice.
  bootstrap().finally(()=>{ if(state.appOwner === null) finishOpening(); });
}
