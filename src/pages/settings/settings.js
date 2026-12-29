import { showFigure } from '../../components/counting.js';
import { setupJumpBar } from '../../components/jump-bar.js';
import { play } from '../../components/motion.js';
import { state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { renderDefaultRateCard } from '../overview/default-rate.js';
import { renderPinCard } from './pin-card.js';
import { renderReminders } from '../overview/reminders.js';

/* What a full backup made now would hold. */
function renderBackupCounts() {
  const { entries, accounts, bills, budgets, recurring, birthdays } = state;
  const wholeMonth = budgets.overallUSD || budgets.overallLBP ? 1 : 0;
  const counts = { entries, accounts, bills, recurring, birthdays };
  for (const [name, list] of Object.entries(counts)) showFigure($(`set-count-${name}`), list.length.toLocaleString('en-US'));
  showFigure($('set-count-budgets'), (budgets.categories.length + wholeMonth).toLocaleString('en-US'));
}

/* Most controls are wired where their features live (display-settings.js,
   default-rate.js, popover.js, restore.js, i18n). This shows their current values. */
export function renderSettings() {
  renderDefaultRateCard();
  renderReminders();
  renderBackupCounts();
  renderPinCard();
}

/* The bell rings when reminders are turned on. */
function ring() {
  const swings = [0, 16, -13, 9, -6, 3, 0].map((angle) => ({ rotate: `${angle}deg` }));
  play($('settings-reminders-bell').firstElementChild, swings, { duration: 700, easing: 'ease-in-out' });
}

/* The arrow falls into its tray, and a new one takes its place. */
function dropArrow(button) {
  play(button.querySelector(':scope > .icon'), [
    { translate: '0 0', opacity: 1 },
    { translate: '0 9px', opacity: 0, offset: 0.45 },
    { translate: '0 -9px', opacity: 0, offset: 0.46 },
    { translate: '0 0', opacity: 1 },
  ], { duration: 460 });
}

export function setupSettings() {
  setupJumpBar($('set-jump'));
  $('rem-toggle-enabled').addEventListener('change', (event) => { if (event.target.checked) ring(); });
  $('set-part-data').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button) dropArrow(button);
  });
}
