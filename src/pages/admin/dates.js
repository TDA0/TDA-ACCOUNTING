// Dates as shown on the Admin page.

export function admDate(iso){ return iso ? new Date(iso).toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'}) : '—'; }

export function admAgo(iso){
  if(!iso) return 'never';
  const m = (Date.now() - new Date(iso)) / 60000;
  if(m < 1) return 'just now'; if(m < 60) return Math.floor(m) + 'm ago';
  if(m < 1440) return Math.floor(m/60) + 'h ago'; if(m < 43200) return Math.floor(m/1440) + 'd ago';
  return admDate(iso);
}
