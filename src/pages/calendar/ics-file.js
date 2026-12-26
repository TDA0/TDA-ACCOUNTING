// Reads the holidays in a calendar (.ics) file.

// Fallback for countries the free Nager/nagerholidays API doesn't cover
// (e.g. Lebanon). Works entirely offline: parses a standard iCalendar
// (.ics) file — the kind you get by subscribing to/exporting a "Holidays
// in <country>" calendar from Google Calendar, Outlook, officeholidays.com
// or calendarlabs.com — and stamps the built-in 'holiday' activity onto
// each event date found in it. Same merge behavior as fetched holidays:
// activities already logged on a day are kept.
function unfoldIcsLines(raw){
  // RFC 5545 line folding: a line that starts with a space or tab is a
  // continuation of the previous line and must be joined to it.
  const rawLines = raw.split(/\r\n|\n|\r/);
  const lines = [];
  for(const line of rawLines){
    if((line.startsWith(' ') || line.startsWith('\t')) && lines.length){
      lines[lines.length-1] += line.slice(1);
    } else {
      lines.push(line);
    }
  }
  return lines;
}

export function parseIcsHolidays(raw){
  const lines = unfoldIcsLines(raw);
  const events = [];
  let cur = null;
  for(const line of lines){
    const trimmed = line.trim();
    const trimmedUpper = trimmed.toUpperCase();
    if(trimmedUpper === 'BEGIN:VEVENT'){ cur = {}; continue; }
    if(trimmedUpper === 'END:VEVENT'){ if(cur && cur.date) events.push(cur); cur = null; continue; }
    if(!cur) continue;
    const idx = trimmed.indexOf(':');
    if(idx === -1) continue;
    const propRaw = trimmed.slice(0, idx);
    const value = trimmed.slice(idx+1);
    const prop = propRaw.split(';')[0].toUpperCase();
    if(prop === 'DTSTART'){
      // Matches "20260101" (all-day) or "20260101T000000Z" (timed) —
      // either way we only need the calendar date portion.
      const m = value.match(/^(\d{4})(\d{2})(\d{2})/);
      if(m) cur.date = `${m[1]}-${m[2]}-${m[3]}`;
    } else if(prop === 'SUMMARY'){
      // Unescape the handful of iCalendar escape sequences that show up
      // in holiday names (commas, semicolons, literal backslashes).
      cur.name = value.replace(/\\n/gi,' ').replace(/\\,/g,',').replace(/\\;/g,';').replace(/\\\\/g,'\\');
    }
  }
  return events;
}
