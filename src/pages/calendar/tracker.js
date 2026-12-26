// Draws the whole Calendar page.
import { renderActivityTypeManager } from './activity-types.js';
import { renderActivityCalendar, renderActivityStats } from './calendar.js';

export function renderTracker(){
  renderActivityCalendar();
  renderActivityStats();
  renderActivityTypeManager();
}
