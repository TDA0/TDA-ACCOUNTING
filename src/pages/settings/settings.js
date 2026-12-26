import { renderDefaultRateCard } from '../overview/default-rate.js';
import { renderReminders } from '../overview/reminders.js';

/* The controls are wired where their features live (display-settings.js,
   default-rate.js, reminders.js, i18n). This only shows their current values. */
export function renderSettings() {
  renderDefaultRateCard();
  renderReminders();
}
