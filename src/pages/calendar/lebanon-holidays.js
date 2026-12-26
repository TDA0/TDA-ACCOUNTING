// The built-in list of public holidays in Lebanon.

// Lebanon (LB) is served from a small built-in dataset instead of
// a live API call: no free no-key holiday API covers Lebanon, and every
// one that does (Calendarific, HolidayAPI, AbstractAPI, etc.) requires
// signing up for a key, which fails the "just works, no setup" bar for
// the one country this feature exists for. The dataset covers 2025-2027
// and is refreshed by hand periodically. Every other country still goes
// through Nager.Date, which is free, keyless, and CORS-enabled, but
// doesn't include Lebanon in its country list.
//
// Fixed-date holidays (New Year, Christmas, Independence Day, etc.) are
// reliable indefinitely. Islamic-calendar holidays (Eid al-Fitr, Eid
// al-Adha, Islamic New Year, Ashura, the Prophet's Birthday) shift ~11
// days earlier each Gregorian year and are only confirmed close to the
// date by moon sighting — the dates below are the best pre-announcement
// estimates and are marked "(est.)"; they can be off by a day and are
// editable in the review step like anything else.
const LEBANON_HOLIDAYS = {
  2025: [
    ['01-01','New Year\'s Day'], ['01-06','Armenian Christmas'], ['02-09','St Maron\'s Day'],
    ['02-14','Rafic Hariri Memorial Day'], ['03-25','Feast of the Annunciation'],
    ['03-31','Eid al-Fitr (est.)'], ['04-01','Eid al-Fitr Holiday (est.)'],
    ['04-18','Good Friday'], ['04-20','Easter Sunday'], ['04-21','Easter Monday'],
    ['04-25','Orthodox Good Friday'], ['04-27','Orthodox Easter'], ['04-28','Orthodox Easter Monday'],
    ['05-01','Labour Day'], ['05-06','Martyrs\' Day'], ['05-25','Liberation and Resistance Day'],
    ['06-06','Eid al-Adha (est.)'], ['06-07','Eid al-Adha Holiday (est.)'],
    ['06-27','Islamic New Year (est.)'], ['07-05','Ashura (est.)'],
    ['08-15','Feast of the Assumption'], ['09-05','Prophet\'s Birthday (est.)'],
    ['11-22','Independence Day'], ['12-25','Christmas Day']
  ],
  2026: [
    ['01-01','New Year\'s Day'], ['01-06','Armenian Christmas'], ['02-09','St Maron\'s Day'],
    ['02-14','Rafic Hariri Memorial Day'], ['03-20','Eid al-Fitr (est.)'], ['03-21','Eid al-Fitr Holiday (est.)'],
    ['03-25','Feast of the Annunciation'], ['04-03','Good Friday'], ['04-05','Easter Sunday'],
    ['04-06','Easter Monday'], ['04-10','Orthodox Good Friday'], ['04-12','Orthodox Easter'],
    ['04-13','Orthodox Easter Monday'], ['05-01','Labour Day'], ['05-06','Martyrs\' Day'],
    ['05-25','Liberation and Resistance Day'], ['05-27','Eid al-Adha (est.)'], ['05-28','Eid al-Adha Holiday (est.)'],
    ['06-17','Islamic New Year (est.)'], ['06-26','Ashura (est.)'],
    ['08-15','Feast of the Assumption'], ['08-25','Prophet\'s Birthday (est.)'],
    ['11-22','Independence Day'], ['12-25','Christmas Day']
  ],
  2027: [
    ['01-01','New Year\'s Day'], ['01-06','Armenian Christmas'], ['02-09','St Maron\'s Day'],
    ['02-14','Rafic Hariri Memorial Day'], ['03-09','Eid al-Fitr (est.)'], ['03-10','Eid al-Fitr Holiday (est.)'],
    ['03-25','Feast of the Annunciation'], ['03-26','Good Friday'], ['03-28','Easter Sunday'],
    ['03-29','Easter Monday'], ['04-30','Orthodox Good Friday'], ['05-02','Orthodox Easter'],
    ['05-03','Orthodox Easter Monday'], ['05-01','Labour Day'], ['05-06','Martyrs\' Day'],
    ['05-16','Eid al-Adha (est.)'], ['05-17','Eid al-Adha Holiday (est.)'], ['05-25','Liberation and Resistance Day'],
    ['06-06','Islamic New Year (est.)'], ['06-15','Ashura (est.)'],
    ['08-14','Prophet\'s Birthday (est.)'], ['08-15','Feast of the Assumption'],
    ['11-22','Independence Day'], ['12-25','Christmas Day']
  ]
};

export function getLebanonHolidays(year){
  const rows = LEBANON_HOLIDAYS[year];
  if(!rows){
    throw Object.assign(new Error(`The built-in Lebanon list only covers ${Object.keys(LEBANON_HOLIDAYS).join(', ')} so far. Try the Calendarific source above for ${year}, or use "Import from calendar file (.ics)" below.`), {isKnown:true});
  }
  return rows.map(([md, name]) => ({date: `${year}-${md}`, name}));
}
