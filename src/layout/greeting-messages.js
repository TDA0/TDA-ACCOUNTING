/* The greetings and messages on the Overview page. Each group is used while
   its conditions match the time on the user's device, and groups can overlap.
   hours: [from, until), which may pass midnight. days: 0 is Sunday.
   A greeting is followed by the user's name; a message stands on its own.
   Arabic and French wording is in src/i18n. Never state anything here about
   the user's money: these are picked without looking at it. */
const GROUPS = [
  { greetings: ['Hello there', 'Good to see you'] },
  {
    hours: [5, 8],
    greetings: ['Rise and shine'],
    messages: [
      'An early start. The day is all yours.',
      'Early hours, clear head.',
      'The quiet part of the morning is a good time to plan.',
    ],
  },
  {
    hours: [5, 12],
    greetings: ['Good morning', 'Wishing you a great morning'],
    messages: [
      'Coffee first, then the numbers.',
      'A new day and a fresh page.',
      'A minute now keeps the whole day in order.',
      "What's the plan for today?",
      'Hope today goes your way.',
      'Small steps this morning count too.',
      'Have a look at your day before it gets busy.',
      'Breakfast, bus or fuel: it only takes a moment to note it.',
    ],
  },
  {
    hours: [12, 14],
    messages: [
      "Lunch break is a good moment to add this morning's spending.",
      'Halfway through the day.',
      'Time for a proper break.',
    ],
  },
  {
    hours: [12, 17],
    greetings: ['Good afternoon', 'Hope your day is going well'],
    messages: [
      'A quick check now saves time tonight.',
      'Anything to add from earlier today?',
      "There's still time to finish what you started.",
      'Found a receipt in your pocket? Now is a good time to note it.',
      'A glass of water, then the next task.',
      'Keep the afternoon simple.',
      'A steady afternoon beats a rushed evening.',
    ],
  },
  {
    hours: [17, 22],
    greetings: ['Good evening', 'Wishing you a lovely evening'],
    messages: [
      'How did today go?',
      'A good time to go over your day.',
      'Two minutes here, then the evening is yours.',
      'Add the last entries while the day is still fresh.',
      'Time to slow down a little.',
      'Dinner can wait two minutes. Or the other way round.',
      'Close the day with a clear picture.',
      'Tomorrow starts easier when today is written down.',
    ],
  },
  { hours: [22, 24], greetings: ['Good evening'] },
  {
    hours: [22, 5],
    greetings: ['Wishing you a calm night'],
    messages: [
      'Still up? This will only take a moment.',
      'The quiet hours are good for clear thinking.',
      'It can wait until morning if you would rather rest.',
      'Working late? Remember to rest too.',
      'A night owl, then.',
      'Nice and quiet at this hour.',
      'One last look, then some sleep.',
    ],
  },
  { hours: [0, 5], messages: ["It's already tomorrow.", 'Past midnight. Sleep is a good investment too.'] },

  { days: [1], hours: [5, 22], messages: ['A new week starts here.'] },
  { days: [3], hours: [5, 22], messages: ['Midweek already.'] },
  { days: [5], hours: [5, 22], greetings: ['Happy Friday'], messages: ["It's Friday. The weekend is close."] },
  { days: [6, 0], hours: [5, 17], greetings: ['Happy weekend'], messages: ['Enjoy your weekend.'] },
  { days: [0], hours: [17, 22], messages: ['A little planning tonight makes Monday lighter.'] },
  { when: (d) => d.getDate() === 1, messages: ['A new month starts today.'] },
  { when: (d) => nextDay(d).getDate() === 1, messages: ['Last day of the month. A good time to look back.'] },
  { when: (d) => d.getMonth() === 0 && d.getDate() === 1, greetings: ['Happy New Year'] },
];

/* The user's own birthday, all day long. */
export const BIRTHDAY = {
  greetings: ['Happy birthday'],
  messages: [
    'Today is your day. Enjoy every minute of it.',
    'Wishing you health, joy and a wonderful year ahead.',
    'Cake first, numbers later.',
    'One more year, and a new one to look forward to.',
  ],
};

const nextDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
const inHours = (hour, [from, until]) => from < until ? hour >= from && hour < until : hour >= from || hour < until;

/* Everything that suits this moment. */
export function greetingsAt(date){
  const groups = GROUPS.filter(({ hours, days, when }) =>
    (!hours || inHours(date.getHours(), hours)) && (!days || days.includes(date.getDay())) && (!when || when(date)));
  return {
    // Listed twice so "Good morning" comes up more often than "Hello there".
    greetings: groups.flatMap(g => g.hours ? [...g.greetings || [], ...g.greetings || []] : g.greetings || []),
    messages: groups.flatMap(g => g.messages || []),
  };
}
