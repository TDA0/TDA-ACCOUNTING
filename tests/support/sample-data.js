"use strict";
// A made-up ledger for the page tests, seen on SAMPLE_DATE. Test data only.
const SAMPLE_DATE = "2026-12-26T10:00:00Z";
const ago = (n) =>
  new Date(Date.UTC(2026, 11, 26) - n * 864e5).toISOString().slice(0, 10);
const cats = ["Food", "Transport", "Rent", "Utilities", "Health", "Shopping"];
const entries = [];
for (let i = 0; i < 60; i++) {
  const inc = i % 12 == 5,
    tr = i % 15 == 7;
  const lbp = !inc && !tr && i % 6 == 5;
  entries.push(
    tr
      ? {
          id: "e" + i,
          date: ago(i * 3),
          type: "transfer",
          amount: 100,
          currency: "USD",
          category: "Transfer",
          note: "",
          accountId: "a2",
          toAccountId: "a1",
          toCurrency: "USD",
          toAmount: 100,
          rate: 89500,
        }
      : {
          id: "e" + i,
          date: ago(i * 3),
          type: inc ? (i % 24 == 5 ? "salary" : "income") : "expense",
          amount: inc ? 850 : [24.5, 60, 12, 140, 33.75, 410000][i % 6],
          currency: lbp ? "LBP" : "USD",
          category: inc ? "Freelance" : cats[i % 6],
          note: i % 3 ? "" : "Note " + i,
          accountId: lbp ? null : i % 2 ? "a1" : "a2",
          rate: 89500,
        },
  );
}
const seed = {
  entries,
  categories: {
    expense: [...cats, "Other"],
    income: ["Freelance", "Gift", "Other"],
  },
  accounts: {
    list: [
      {
        id: "a1",
        name: "Cash",
        type: "cash",
        currency: "USD",
        startingBalance: 200,
      },
      {
        id: "a2",
        name: "Bank",
        type: "bank",
        currency: "USD",
        startingBalance: -1500.5,
      },
    ],
    legacyMigrated: true,
  },
  budgets: {
    overallUSD: 1200,
    overallLBP: 0,
    categories: [
      { id: "b1", category: "Food", usd: 20, lbp: 0 },
      { id: "b2", category: "Rent", usd: 500, lbp: 1000000 },
    ],
  },
  bills: [
    {
      id: "x1",
      name: "Internet",
      amount: 45,
      currency: "USD",
      category: "Utilities",
      frequency: "monthly",
      dueDay: 28,
      paidPeriods: { "2026-11": true },
      createdAt: ago(90),
    },
    {
      id: "x2",
      name: "Tax",
      amount: 9000000,
      currency: "LBP",
      category: "",
      frequency: "yearly",
      dueDay: 3,
      dueMonth: 12,
      paidPeriods: {},
      createdAt: ago(400),
    },
  ],
  recurring: [
    {
      id: "r1",
      name: "Rent",
      type: "expense",
      amount: 500,
      currency: "USD",
      category: "Rent",
      accountId: "a2",
      frequency: "monthly",
      startDate: ago(20),
      nextDate: "2027-01-06",
      endDate: null,
      active: true,
    },
  ],
  activityRecords: {
    "2026-12-01": { activities: ["work"], note: "" },
    "2026-12-05": { activities: ["gym", "dayoff"], note: "x" },
  },
  birthdays: [
    { id: "me", day: 14, month: 3, year: 1996, enabled: true },
    { id: "p1", name: "Sara", who: "family", day: 28, month: 12, year: 2000, enabled: true },
    { id: "p2", name: "Omar", who: "friend", day: 26, month: 12, year: null, enabled: true },
    { id: "p3", name: "Leap", who: "friend", day: 29, month: 2, year: 2004, enabled: false },
  ],
  exchangeRateSetting: { rate: 89500 },
  profile: {
    username: "Test user",
    avatar: "",
    jobTitle: "",
    jobTitleHistory: [{ date: "2026-01-01", title: "Designer" }],
  },
};
// The same ledger with the hard cases: amounts in the billions, long names,
// transfers between currencies and days with many activities and notes.
const large = {
  ...seed,
  entries: [
    ...entries,
    ...[2249302, 57600000, 1234567890.5].map((amount, i) => ({
      id: "big" + i, date: ago(i), type: ["expense", "salary", "expense"][i], amount, currency: "LBP",
      category: ["Mobile Recharge", "Salary", "Household maintenance and repairs"][i],
      note: "A longer note about what this was for", accountId: "a3", rate: 90000,
    })),
    { id: "big3", date: ago(1), type: "transfer", amount: 30, currency: "USD", category: "Transfer", note: "",
      accountId: null, toAccountId: null, toCurrency: "LBP", toAmount: 2670000, rate: 89000 },
    { id: "big4", date: ago(2), type: "transfer", amount: 125430.75, currency: "USD", category: "Transfer", note: "",
      accountId: "a2", toAccountId: "a3", toCurrency: "LBP", toAmount: 11288767500, rate: 90000 },
    { id: "big5", date: ago(3), type: "expense", amount: 98765.43, currency: "USD", category: "Other", note: "", accountId: "a2", rate: 90000 },
    { id: "big6", date: ago(8), type: "expense", amount: 500, currency: "LBP", category: "Other", note: "", accountId: null, rate: 90000 },
  ],
  categories: { ...seed.categories, expense: [...seed.categories.expense, "Household maintenance and repairs", "Mobile Recharge"] },
  accounts: {
    ...seed.accounts,
    list: [
      ...seed.accounts.list,
      { id: "a3", name: "Cash LBP", type: "cash", currency: "LBP", startingBalance: -23000000 },
      { id: "a4", name: "Family savings account in Beirut", type: "bank", currency: "LBP", startingBalance: 9876543210.25 },
    ],
  },
  budgets: { ...seed.budgets, overallLBP: 900000000, categories: [...seed.budgets.categories,
    { id: "b3", category: "Household maintenance and repairs", usd: 98000, lbp: 1500000000 }] },
  bills: [...seed.bills, { id: "x3", name: "Building generator subscription", amount: 125000000, currency: "LBP",
    category: "Household maintenance and repairs", accountId: "a4", frequency: "monthly", dueDay: 27, paidPeriods: {}, createdAt: ago(90) }],
  recurring: [...seed.recurring, { id: "r2", name: "Building generator subscription", type: "expense", amount: 1250000000,
    currency: "LBP", category: "Household maintenance and repairs", accountId: "a4", frequency: "monthly", startDate: ago(20),
    nextDate: "2027-01-06", endDate: "2027-12-06", active: true }],
  birthdays: [
    { id: "me", day: 21, month: 12, year: 1996, enabled: true },
    ...["Sara", "Maximiliano Alexander Abdelrahman-Fitzgerald", "Omar", "Lea", "Karim", "Nour", "Rami"].map((name, i) => (
      { id: "p" + i, name, who: i % 2 ? "friend" : "family", day: i < 3 ? 21 : 20 + i, month: 12, year: i % 3 ? null : 1990, enabled: true })),
  ],
  activityTypes: [
    ["work", "\u{1F4BC}", "Work", "#2F6478"], ["dayoff", "\u{1F3D6}\uFE0F", "Day Off", "#A9803F"], ["holiday", "\u{1F389}", "Holiday", "#9C4438"],
    ["gym", "\u{1F3CB}\uFE0F", "Gym", "#3E6B4F"], ["pay", "\u{1F4B0}", "Salary day", "#22ff00"], ["study", "\u{1F4DA}", "Study", "#1E3D32"],
  ].map(([id, icon, name, color]) => ({ id, icon, name, color, enabled: true })),
  activityRecords: Object.fromEntries(Array.from({ length: 27 }, (_, i) => {
    const activities = i % 7 === 3 ? ["holiday", "work", "pay"] : i % 7 > 4 ? ["dayoff"] : ["work"];
    return ["2026-12-" + String(i + 1).padStart(2, "0"), { activities: i === 20 ? ["holiday", "work", "pay", "gym", "study", "dayoff"] : activities, note: i % 7 === 3 || i === 20 ? "Independence & Liberation" : "" }];
  })),
};
// As the site stores it when used without an account.
const stored = (data) => Object.fromEntries(
  Object.entries(data).map(([k, v]) => ["accounting:" + k, JSON.stringify(v)]),
);
const sampleStorage = stored(seed);
const largeStorage = stored(large);
module.exports = { SAMPLE_DATE, sampleStorage, largeStorage };
