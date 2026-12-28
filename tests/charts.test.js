'use strict';
// The bar charts: every group has a name, the scale fits the amounts, nothing is
// drawn where there is no money, and the period buttons stand in even rows.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, clickIn } = require('./support/app');

after(shutdown);

const phone = { width: 360, height: 800 };
const pick = (page, unit, count) => clickIn(page, `#ov-chart-presets [data-unit="${unit}"][data-count="${count}"]`);
const setRange = (page, id, value) => page.evaluate(([i, v]) => {
  document.getElementById(i).value = v;
  document.getElementById(i).dispatchEvent(new Event('change', { bubbles: true }));
}, [id, value]);

// What each group shows: its name, the text under it, the drawn bars and, once selected, the amounts.
const readChart = (page, id) => page.evaluate((chartId) => {
  const chart = document.getElementById(chartId);
  const plot = chart.querySelector('.chart-axis').getBoundingClientRect();
  return [...chart.querySelectorAll('.bar-col')].map((col) => {
    col.click();
    const label = col.querySelector('.bl');
    return {
      name: col.getAttribute('aria-label'),
      label: label.innerText.trim(),
      fits: label.scrollWidth <= label.clientWidth + 1,
      heights: [...col.querySelectorAll('.bar')].map((bar) => bar.getBoundingClientRect().height / plot.height),
      amounts: [...chart.querySelectorAll('.chart-value b')].map((b) => b.textContent),
    };
  });
}, id);
const amountOf = (text) => Number(text.replace(/[^\d.-]/g, ''));
const rowsOf = (page, selector) => page.evaluate((s) => {
  const rows = {};
  for (const b of document.querySelectorAll(s)) {
    const r = b.getBoundingClientRect();
    (rows[Math.round(r.top)] ||= []).push(Math.round(r.width));
  }
  return Object.values(rows);
}, selector);

for (const lang of ['en', 'ar', 'fr']) {
  test(`every group of the Overview chart has a name under it (${lang})`, async () => {
    const { device, page } = await openSample({ lang, viewport: phone, large: true });
    await clickIn(page, '.tab-btn[data-tab="overview"]');
    for (const [unit, count] of [['day', 7], ['day', 30], ['month', 6], ['month', 12], ['year', 3]]) {
      await pick(page, unit, count);
      const groups = await readChart(page, 'ov-bars');
      assert.equal(groups.length, count);
      for (const g of groups) assert.ok(g.label && g.fits, `${count} ${unit}: ${g.name} is named (${g.label})`);
    }
    const rows = await rowsOf(page, '#ov-chart-presets button');
    assert.deepEqual(rows.map((r) => r.length), [3, 3]);
    assert.ok(Math.max(...rows.flat()) - Math.min(...rows.flat()) <= 1, 'the period buttons are equally wide');
    assert.deepEqual(page.problems, []);
    await device.close();
  });
}

test('bars match the amounts, and there is no bar without money', async () => {
  const { device, page } = await openSample({ viewport: phone, large: true });
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  for (const currency of ['USD', 'LBP']) {
    await clickIn(page, `#ov-curr-toggle [data-c="${currency}"]`);
    await pick(page, 'month', 12);
    const groups = await readChart(page, 'ov-bars');
    const [largest] = groups.flatMap((g) => g.amounts.map((a, i) => [amountOf(a), g.heights[i]])).sort((a, b) => b[0] - a[0]);
    for (const g of groups) g.amounts.forEach((text, i) => {
      const amount = amountOf(text);
      if (!amount) assert.equal(g.heights[i], 0, `${g.name}: no bar for ${text}`);
      else assert.ok(Math.abs(g.heights[i] - amount / largest[0] * largest[1]) < 0.02, `${g.name}: ${text} is drawn to scale`);
    });
    assert.ok(largest[1] > 0.5 && largest[1] <= 1.001, 'the scale fits the largest amount');
  }
  // The figures the sample ledger adds up to for December.
  await clickIn(page, '#ov-curr-toggle [data-c="USD"]');
  const december = (await readChart(page, 'ov-bars')).at(-1);
  assert.deepEqual([december.name, ...december.amounts], ['December 2026', '$850.00', '$99,072.18']);
  await device.close();
});

test('a custom period has its own button and fields', async () => {
  const { device, page } = await openSample({ viewport: phone });
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  const custom = page.locator('#ov-range-custom');
  assert.equal(await custom.isVisible(), false);
  await clickIn(page, '#ov-chart-presets button:last-child');
  assert.equal(await custom.isVisible(), true);
  await setRange(page, 'ov-chart-count', '24');
  assert.equal(await page.locator('#ov-chart-title').textContent(), 'Last 24 months');
  assert.equal(await page.locator('#ov-bars .bar-col').count(), 24);
  const newest = await page.evaluate(() => {
    const box = document.querySelector('#ov-bars .chart-scroll').getBoundingClientRect();
    return document.querySelector('#ov-bars .bar-col:last-of-type').getBoundingClientRect().right <= box.right + 1;
  });
  assert.ok(newest, 'a long chart opens at its newest end');
  await pick(page, 'month', 6);
  assert.equal(await custom.isVisible(), false);
  await device.close();
});

for (const lang of ['en', 'ar', 'fr']) {
  test(`years keep their names apart, however many there are (${lang})`, async () => {
    for (const width of [320, 360, 393, 1280]) {
      const { device, page } = await openSample({ lang, viewport: { width, height: 800 } });
      await clickIn(page, '.tab-btn[data-tab="overview"]');
      await clickIn(page, '#ov-chart-presets button:last-child');
      await setRange(page, 'ov-chart-unit', 'year');
      for (const count of [2, 5, 7, 8, 10]) {
        await setRange(page, 'ov-chart-count', String(count));
        const years = await readChart(page, 'ov-bars');
        assert.equal(years.length, count);
        for (const y of years) {
          assert.ok(y.fits, `${count} years at ${width}px: ${y.label} fits under its bars`);
          assert.equal(y.label, y.name, 'a year is written in full');
        }
        const scroll = await page.evaluate(() => {
          const chart = document.querySelector('#ov-bars .chart-scroll');
          const box = chart.getBoundingClientRect();
          const inView = (col) => {
            const r = col.getBoundingClientRect();
            return r.left >= box.left - 1 && r.right <= box.right + 1;
          };
          const cols = [...chart.querySelectorAll('.bar-col')];
          cols.at(-1).scrollIntoView({ inline: 'nearest', block: 'nearest' });
          const newest = inView(cols.at(-1));
          cols[0].scrollIntoView({ inline: 'nearest', block: 'nearest' });
          return { newest, oldest: inView(cols[0]), room: chart.scrollWidth - chart.clientWidth, width: chart.clientWidth, page: document.documentElement.scrollWidth - innerWidth };
        });
        assert.ok(scroll.newest && scroll.oldest, `${count} years at ${width}px: every year can be reached`);
        assert.equal(scroll.room > 1, count * 40 > scroll.width, `${count} years at ${width}px scroll only when they do not fit`);
        assert.ok(scroll.page <= 0, 'only the chart scrolls, not the page');
      }
      await device.close();
    }
  });
}

for (const [lang, names] of [
  ['en', ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']],
  ['fr', ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']],
  ['ar', ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول']],
]) {
  test(`a month is always called by its name (${lang})`, async () => {
    for (const width of [320, 360, 1280]) {
      const { device, page } = await openSample({ lang, viewport: { width, height: 800 } });
      await clickIn(page, '.tab-btn[data-tab="overview"]');
      await clickIn(page, '#ov-chart-presets button:last-child');
      for (const count of [3, 6, 12, 36]) {
        await setRange(page, 'ov-chart-count', String(count));
        const months = await readChart(page, 'ov-bars');
        assert.deepEqual(months.map((m) => m.label), Array.from({ length: count }, (_, i) => names[i % 12 + (count < 12 ? 12 - count : 0)]));
        for (const m of months) assert.ok(m.fits, `${count} months at ${width}px: ${m.label} fits under its bars`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'only the chart scrolls, not the page');
      }
      await device.close();
    }
  });

  test(`the report of a year names its months on a phone (${lang})`, async () => {
    const { device, page } = await openSample({ lang, viewport: phone });
    await clickIn(page, '.tab-btn[data-tab="report"]');
    await clickIn(page, '[data-quick="this-year"]');
    await clickIn(page, '#btn-generate');
    const chart = await page.evaluate(() => {
      const scroller = document.querySelector('.report-doc .rpt-scroll');
      const spans = [...scroller.querySelectorAll('.rpt-labels span')];
      const scale = scroller.querySelector('.rpt-grid span');
      const at = () => Math.round(scale.getBoundingClientRect().left);
      const before = at();
      spans.at(-1).scrollIntoView({ inline: 'end', block: 'nearest' });
      return {
        names: spans.map((el) => el.innerText), wide: spans.filter((el) => el.scrollWidth > el.clientWidth + 1 || el.clientHeight > 20).length,
        moved: Math.abs(scroller.scrollLeft) > 10, stays: at() === before, page: document.documentElement.scrollWidth - innerWidth,
      };
    });
    assert.deepEqual(chart, { names, wide: 0, moved: true, stays: true, page: 0 });
    await device.close();
  });
}

for (const lang of ['en', 'ar', 'fr']) {
  test(`month names under days and weeks stay apart when entries are rare (${lang})`, async () => {
    const { device, page } = await openSample({ lang, viewport: phone, large: true });
    await clickIn(page, '.tab-btn[data-tab="stats"]');
    await clickIn(page, '#stats-scope-toggle [data-scope="year"]');
    for (const gran of ['daily', 'weekly']) {
      await clickIn(page, `#stats-trend-toggle [data-gran="${gran}"]`);
      for (const id of ['stats-trend-usd', 'stats-trend-lbp']) {
        const names = await page.evaluate((chart) => [...document.querySelectorAll(`#${chart} .bl-sub`)]
          .filter((el) => el.textContent.trim()).map((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            const { left, right } = range.getBoundingClientRect();
            return { text: el.textContent, left, right };
          }).sort((a, b) => a.left - b.left), id);
        assert.ok(names.length > 1, `${id} names its months`);
        names.slice(1).forEach((n, i) => assert.ok(n.left >= names[i].right + 1, `${id}, ${gran}: ${names[i].text} and ${n.text} stay apart`));
      }
    }
    await device.close();
  });
}

test('on Statistics a loss is drawn below zero, and arrow keys move through the groups', async () => {
  const { device, page } = await openSample({ viewport: phone, large: true });
  await clickIn(page, '.tab-btn[data-tab="stats"]');
  await clickIn(page, '#stats-scope-toggle [data-scope="year"]');
  await clickIn(page, '#stats-trend-toggle [data-gran="monthly"]');
  const months = await readChart(page, 'stats-trend-usd');
  for (const m of months) assert.ok(Math.abs(amountOf(m.amounts[0]) - amountOf(m.amounts[1]) - amountOf(m.amounts[2])) < 0.011, m.name);
  const below = await page.evaluate(() => [...document.querySelectorAll('#stats-trend-usd .bar-col')].map((col) => {
    const zero = document.querySelector('#stats-trend-usd .chart-grid.zero').getBoundingClientRect().top;
    return Math.abs(col.querySelector('.bar.net')?.getBoundingClientRect().top - zero) < 1.5;
  }));
  assert.deepEqual(below, months.map((m) => amountOf(m.amounts[2]) < 0));
  await page.locator('#stats-trend-usd .bar-col[aria-pressed="true"]').press('ArrowLeft');
  assert.equal(await page.locator('#stats-trend-usd .chart-name').textContent(), months.at(-2).name);
  const weekday = await page.locator('#stats-weekday-usd .chart-name').textContent();
  assert.equal(weekday, 'Wednesday', 'the weekday chart starts at the largest');
  await device.close();
});
