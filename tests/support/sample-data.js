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
  exchangeRateSetting: { rate: 89500 },
  profile: {
    username: "Test user",
    avatar: "",
    jobTitle: "",
    jobTitleHistory: [{ date: "2026-01-01", title: "Designer" }],
  },
};
// As the site stores it when used without an account.
const sampleStorage = Object.fromEntries(
  Object.entries(seed).map(([k, v]) => ["accounting:" + k, JSON.stringify(v)]),
);
module.exports = { SAMPLE_DATE, sampleStorage };
