'use strict';
// Runs in the page: lists text that is cut off, broken inside a word, covered
// by other text or a button, or spilling out of its card, cell or tag.
module.exports = () => {
  const found = new Set();
  const root = document.querySelector('.modal-overlay.open') || document.querySelector('.panel.active');
  // A window's buttons stay on the screen while the rest scrolls behind them. At its end nothing may be covered.
  const box = root.querySelector(':scope > .modal-box');
  if (box) box.scrollTop = box.scrollHeight;
  // A page may have scrolled to what was just opened. At its top nothing passes under the bar that jumps between its parts.
  scrollTo({ top: 0, behavior: 'instant' });
  // The same goes for the bar with the Add button on New entry: it comes to rest below the form.
  const bar = root.querySelector('.ticket');
  if (bar) scrollTo(0, bar.parentElement.getBoundingClientRect().bottom + scrollY - innerHeight / 2);
  const label = (el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${el.textContent.trim().slice(0, 40)}"`;
  const visible = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
    && !el.closest('.visually-hidden, .table-scroll, .report-doc, .chart-scroll, .pdf-thumbs, option');
  if (document.documentElement.scrollWidth > innerWidth) found.add(`page is ${document.documentElement.scrollWidth}px wide`);
  const boxes = [];
  const range = document.createRange();
  const scopes = [root, document.querySelector('.topbar'), document.querySelector('.bottom-bar'), document.querySelector('.site-footer')];
  for (const scope of scopes) {
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    for (let node; (node = walker.nextNode());) {
      const el = node.parentElement;
      if (!node.data.trim() || !visible(el)) continue;
      const style = getComputedStyle(el);
      if (style.clipPath !== 'none') continue;
      // A single word on two lines was broken in the middle.
      for (const word of node.data.matchAll(/[^\s\-\u2013\u2014/@]+/g)) {
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0.5).map((r) => Math.round(r.top / 6)));
        if (lines.size > 1 && word[0].length < 22) found.add('word broken: ' + word[0] + ' in ' + label(el));
      }
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        if (r.width < 1) continue;
        boxes.push({ el, l: r.left, r: r.right, t: r.top + r.height * 0.2, b: r.bottom - r.height * 0.2 });
        for (let p = el; p && p !== scope.parentElement; p = p.parentElement) {
          const ps = getComputedStyle(p);
          if (ps.display === 'inline' || ps.display === 'contents') continue;
          const box = p.getBoundingClientRect();
          const framed = ps.backgroundColor !== 'rgba(0, 0, 0, 0)' || ps.borderInlineEndWidth !== '0px' || ps.overflowX !== 'visible';
          if (framed && (r.right > box.right + 1 || r.left < box.left - 1)) found.add('spills out of ' + label(p) + ': ' + label(el));
        }
      }
    }
    for (const el of scope.querySelectorAll('button, .actcal-note-badge, .bulk-check, .switch, input:not([type="hidden"]), select')) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width) boxes.push({ el, l: r.left, r: r.right, t: r.top, b: r.bottom });
    }
  }
  // The bars stay in place while the page scrolls under them, so compare only within one part.
  const part = (el) => scopes.findIndex((s) => s.contains(el));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el) || part(a.el) !== part(b.el)) continue;
    if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1.5) {
      // A button inside a field, which keeps its text clear of it.
      const field = a.el.closest('.pw-field, .list-search');
      if (field && field === b.el.closest('.pw-field, .list-search')) continue;
      found.add('overlap: ' + label(a.el) + ' and ' + label(b.el));
    }
  }
  if (box) box.scrollTop = 0;
  if (bar) scrollTo(0, 0);
  return [...found].slice(0, 12);
};
