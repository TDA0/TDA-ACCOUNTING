// Draws the whole Calendar page.
import { renderActivityTypeManager } from './activity-types.js';
import { renderBirthdays } from './birthdays.js';
import { renderActivityCalendar, renderActivityStats } from './calendar.js';

export function renderTracker(){
  renderActivityCalendar();
  renderActivityStats();
  renderBirthdays();
  renderActivityTypeManager();
}
