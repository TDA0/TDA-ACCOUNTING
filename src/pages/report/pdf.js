import { translate, translateTree } from '../../i18n/index.js';
import { state } from '../../state.js';
import { logoMark, logoTile } from '../../icons/logo.js';
import { SHORT_TABLE_ROWS } from './report.js';

// ---------- PDF preview + download ----------
// The PDF is built from real A4 "sheets". The report is laid out once at the
// exact printable width inside a hidden, fixed-width frame (so phone-size
// media queries can never change the layout), cut into pages at safe points
// (never through a table row, heading or tile), and every page is drawn onto
// its own A4 sheet together with a running header and a page number. On the
// first page the green cover reaches the edges of the paper.
// The preview shows those very same rendered pages and the download is a PDF
// made from them, so preview, download and page numbers always agree.
const PDF_MARGINS_MM = [22, 14, 17, 14];   // top, left, bottom, right
// Sharp enough to zoom into on a phone and to print: 288 dots per inch. Very
// long reports use less, so the file stays easy to send.
export const pdfCanvasScale = (pages) => pages <= 20 ? 3 : 2;
export const PDF_JPEG_QUALITY = 0.92;
const MM_PX = 96 / 25.4;
// Content is kept this many px clear of every page edge, and each page window
// is that much shorter than the slice it shows. Without the gap, browsers'
// pixel snapping can let the top hairline of the *next* page's first element
// peek in above the footer.
const PDF_EDGE_GAP_PX = 8;
export const PDF_DL_LABEL = 'Download PDF';

state.pdfJob = 0;          // bumped to cancel a build that is still running
state.pdfPages = [];       // rendered page images (data URLs), index = page - 1
state.pdfTotalPages = 0;
state.pdfPageNum = 1;
state.pdfBlobUrl = null;

export function pdfGeometry(landscape){
  const pageWmm = landscape ? 297 : 210, pageHmm = landscape ? 210 : 297;
  const mt = PDF_MARGINS_MM[0], ml = PDF_MARGINS_MM[1], mb = PDF_MARGINS_MM[2], mr = PDF_MARGINS_MM[3];
  return {
    landscape, pageWmm, pageHmm, mt, ml, mb, mr,
    innerWmm: pageWmm - ml - mr,
    innerHmm: pageHmm - mt - mb,
    framePxW: Math.ceil(pageWmm * MM_PX),
    framePxH: Math.ceil(pageHmm * MM_PX) + 8
  };
}

// The frame gets a copy of the app's stylesheets, so the report looks exactly
// as it does on the page — but at a fixed A4 width regardless of the device.
export function createPdfFrame(g, place = document.body){
  return new Promise((resolve) => {
    let head = '';
    document.querySelectorAll('link[rel="stylesheet"], style').forEach(n => { head += n.outerHTML; });
    const f = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true');
    f.tabIndex = -1;
    f.style.cssText = 'position:fixed;left:-20000px;top:0;border:0;opacity:0;pointer-events:none;' +
      'width:' + g.framePxW + 'px;height:' + g.framePxH + 'px;';
    let done = false;
    const finish = () => { if(!done){ done = true; resolve(f); } };
    f.onload = () => {
      let ok = false;
      try{ ok = f.contentDocument && f.contentDocument.documentElement.getAttribute('data-pdf-frame') === '1'; }catch(_e){}
      if(ok) finish();
    };
    setTimeout(finish, 8000);
    f.srcdoc = '<!DOCTYPE html><html data-pdf-frame="1"><head><meta charset="utf-8">' + head +
      '<style>html,body{margin:0!important;padding:0!important;height:auto!important;min-height:0!important;' +
      'background:#fff!important;}body::before,body::after{display:none!important;}</style></head><body></body></html>';
    place.appendChild(f);
  });
}

export async function pdfFontsReady(doc){
  try{
    if(!doc.fonts) return;
    const wanted = [400, 500, 600, 700].flatMap(w => [`${w} 12px 'IBM Plex Sans'`, `${w} 12px 'IBM Plex Sans Arabic'`]);
    const all = Promise.all(wanted.map(f => doc.fonts.load(f).catch(() => {}))).then(() => doc.fonts.ready);
    await Promise.race([all, new Promise(r => setTimeout(r, 5000))]);
  }catch(_e){}
}

// rAF is paused in a background tab, so never wait on it for more than a moment.
export const nextFrame = () => new Promise(r => { requestAnimationFrame(() => r()); setTimeout(r, 120); });

// Inserts spacer blocks so that nothing gets cut by a page boundary:
//  • table rows, stat/highlight tile grids and month blocks are kept whole
//  • a small section (up to half a page) is kept whole; a longer one flows
//    across pages row by row, and its table header repeats on each page
//  • a heading always travels with the first row / block after it
function paginateReportClone(container, pageH){
  const doc = container.ownerDocument;
  const box = (el) => {
    const r = el.getBoundingClientRect(), t = container.getBoundingClientRect().top;
    return { top: r.top - t, bottom: r.bottom - t, h: r.height };
  };
  const crosses = (top, bottom) =>
    Math.floor((top + 0.5) / pageH) !== Math.floor((bottom + PDF_EDGE_GAP_PX - 0.05) / pageH);
  const nextPageTop = (y) => (Math.floor((y + 0.5) / pageH) + 1) * pageH;
  // A short table is kept in one piece, but only when that doesn't strand a big
  // blank gap: if moving it whole to the next page would leave more than ~30% of
  // this page empty, it flows row by row instead (header repeats on the next page).
  const keepTableWhole = (t) => {
    if(t.classList.contains('actcal-print')) {
      // A month reads as one picture, unless moving it would leave the page nearly empty.
      return box(t).h <= pageH * 0.9 && nextPageTop(box(t).top) - box(t).top < pageH * 0.6;
    }
    if(t.rows.length > SHORT_TABLE_ROWS) return false;
    const tb = box(t);
    if(tb.h > pageH * 0.6) return false;
    if(crosses(tb.top, tb.bottom) && (nextPageTop(tb.top) - tb.top) > pageH * 0.3) return false;
    return true;
  };

  // The row that must still fit for a table to start on this page, so that a
  // heading is never followed by one or two lines and a page break.
  const startRow = (t) => t.tBodies[0].rows[Math.min(2, t.tBodies[0].rows.length - 1)];

  // Push `el` (plus a repeated table header when it's a mid-table row) to
  // the top of the next page.
  function breakBefore(el){
    const target = nextPageTop(box(el).top);
    let spacer, sizer;
    if(el.tagName === 'TR'){
      const cols = Array.from(el.children).reduce((n, c) => n + (c.colSpan || 1), 0) || 1;
      spacer = doc.createElement('tr');
      sizer = doc.createElement('td');
      sizer.colSpan = cols;
      sizer.style.cssText = 'padding:0;border:0;height:0;';
      spacer.appendChild(sizer);
    } else {
      spacer = sizer = doc.createElement('div');
      sizer.style.cssText = 'height:0;margin:0;padding:0;border:0;';
    }
    spacer.className = 'pdf-pgbreak';
    el.parentNode.insertBefore(spacer, el);
    if(el.tagName === 'TR' && el.parentNode.tagName === 'TBODY'){
      const table = el.closest('table');
      if(table && table.tHead){
        Array.from(table.tHead.rows).forEach(hr => {
          const c = hr.cloneNode(true);
          c.classList.add('pdf-rephead');
          el.parentNode.insertBefore(c, el);
        });
      }
    }
    // Margins can shift things a little; nudge the spacer until whatever
    // follows it starts exactly on the page edge.
    let h = Math.max(0, target - box(spacer.nextElementSibling).top);
    for(let i = 0; i < 4; i++){
      sizer.style.height = h + 'px';
      const d = target - box(spacer.nextElementSibling).top;
      if(Math.abs(d) < 0.3) break;
      h = Math.max(0, h + d);
    }
  }

  // Bottom edge of the first block after a heading (first row when that
  // block is a table), capped so a huge block can't drag its heading along.
  function firstAfterBottom(h){
    let n = h.nextElementSibling;
    if(n && n.classList.contains('rpt-note') && n.nextElementSibling) n = n.nextElementSibling;
    if(!n) return box(h).bottom;
    const t = n.tagName === 'TABLE' ? n : (n.querySelector ? n.querySelector('table') : null);
    if(t && t.tBodies[0] && t.tBodies[0].rows[0] && box(t).top - box(n).top < 40){
      // a short table travels with its heading in full; a long one only by its first row
      if(keepTableWhole(t)) return box(t).bottom;
      return box(startRow(t)).bottom;
    }
    const nb = box(n);
    // A tile grid / month block that fits on one page is moved as a whole, so
    // its heading has to go with all of it (not just its first 30%), or the
    // heading gets left alone at the foot of the previous page.
    const movesWhole = n.matches && n.matches('.month-block, .rpt-chart, .rpt-tiles');
    if(movesWhole && nb.h <= pageH - PDF_EDGE_GAP_PX - 1) return nb.bottom;
    return Math.min(nb.bottom, nb.top + pageH * 0.3);
  }

  const list = container.querySelectorAll(
    '.report-section, .month-block, .rpt-chart, .rpt-tiles, .report-footer,' +
    ' h3, h4, h5, table.report-table, table.actcal-print, tbody > tr'
  );
  Array.prototype.forEach.call(list, (el) => {
    if(!el.isConnected || el.classList.contains('pdf-pgbreak') || el.classList.contains('pdf-rephead')) return;
    const tag = el.tagName;
    if(el.classList.contains('report-footer')){
      // The closing footer must appear in every report: try a tighter gap first,
      // and if it still doesn't fit, move it to the next page. A short last
      // section goes with it, so a page never holds this one line alone.
      let fb = box(el);
      if(crosses(fb.top, fb.bottom)){
        el.style.marginTop = '4px';
        fb = box(el);
        if(crosses(fb.top, fb.bottom)){
          el.style.marginTop = '';
          const last = el.previousElementSibling;
          const goesAlong = last && box(last).h <= pageH * 0.4 && !crosses(box(last).top, box(last).bottom)
            && !last.previousElementSibling?.classList.contains('pdf-pgbreak');
          breakBefore(goesAlong ? last : el);
        }
      }
      return;
    }
    if(tag === 'TR'){
      // The first body row travels with its table header (table rule below).
      if(el === el.parentNode.rows[0]) return;
      // The last rows stay together, so a total is never alone on a page.
      const rows = el.parentNode.rows, left = rows.length - 1 - Array.prototype.indexOf.call(rows, el);
      const together = left === 2 && rows[rows.length - 1].classList.contains('total-row') ? rows[rows.length - 1] : el;
      if(crosses(box(el).top, box(together).bottom)) breakBefore(el);
    } else if(tag === 'TABLE'){
      if(!el.tBodies[0] || !el.tBodies[0].rows[0]) return;
      const tb = box(el);
      if(keepTableWhole(el)){
        if(crosses(tb.top, tb.bottom)) breakBefore(el);
      } else if(crosses(tb.top, box(startRow(el)).bottom)){
        breakBefore(el);
      }
    } else if(tag === 'H3' || tag === 'H4' || tag === 'H5'){
      if(crosses(box(el).top, firstAfterBottom(el))) breakBefore(el);
    } else {
      const b = box(el);
      const limit = el.classList.contains('report-section') ? pageH * 0.5 : pageH - PDF_EDGE_GAP_PX - 1;
      if(b.h <= limit && crosses(b.top, b.bottom)){
        breakBefore(el);
      } else if(b.h > limit && el.classList.contains('month-block')){
        // Too tall for one page, so it has to flow — but never start it (box
        // outline, heading and all) at the foot of a page with its first
        // content on the next one.
        const hd = el.querySelector('h4');
        if(hd && crosses(b.top, firstAfterBottom(hd))) breakBefore(el);
      }
    }
  });

  // Safety pass: spacers inserted further down can shift things, and fonts
  // can differ by a pixel or two between measuring and drawing. Re-check
  // every heading and push it to the next page if it is clipped by the page
  // edge or has been left alone at the foot of a page, away from its content.
  const pageOf = (y) => Math.floor((y + 0.5) / pageH);
  for(let pass = 0; pass < 3; pass++){
    let moved = false;
    Array.prototype.forEach.call(container.querySelectorAll('h3, h4, h5'), (h) => {
      if(!h.isConnected) return;
      const prev = h.previousElementSibling;
      if(prev && prev.classList.contains('pdf-pgbreak')) return;
      let n = h.nextElementSibling;
      while(n && n.classList.contains('pdf-pgbreak')) n = n.nextElementSibling;
      const hb = box(h);
      const nextTop = n ? box(n).top : hb.bottom;
      if(crosses(hb.top, hb.bottom) || pageOf(hb.top) !== pageOf(nextTop + 1)){
        breakBefore(h);
        moved = true;
      }
    });
    if(!moved) break;
  }
}

// Lays the whole report out once at printable width, works out where every
// page ends (paginateReportClone inserts spacers so nothing straddles a page
// edge) and returns what is needed to draw each page later.
export async function layoutPdfReport(frame, sourceEl, g){
  const doc = frame.contentDocument;
  doc.documentElement.dir = document.documentElement.dir;
  doc.documentElement.lang = document.documentElement.lang;
  const stage = doc.createElement('div');
  stage.style.cssText = 'position:relative;width:' + g.innerWmm + 'mm;background:#fff;';
  translateTree(sourceEl);
  const rep = sourceEl.cloneNode(true);
  rep.classList.add('pdf-export');
  stage.appendChild(rep);
  doc.body.appendChild(stage);
  void stage.offsetHeight;
  await pdfFontsReady(doc);

  // Tall enough that the frame never shows a scrollbar (which would narrow it).
  frame.style.height = Math.ceil(stage.scrollHeight + 300) + 'px';

  const probe = doc.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;left:0;top:0;width:1mm;height:' + g.innerHmm + 'mm;';
  doc.body.appendChild(probe);
  const pageH = probe.getBoundingClientRect().height;
  probe.remove();

  // The page rows are already translated; the running header is not part of them.
  const running = [rep.dataset.runTitle, rep.dataset.runPeriod].map(t => translate(t)).join(' · ');
  const top = stage.getBoundingClientRect().top;
  const coverH = rep.querySelector('.rpt-cover').getBoundingClientRect().bottom - top;
  paginateReportClone(stage, pageH);

  const total = rep.getBoundingClientRect().bottom - stage.getBoundingClientRect().top;
  const pages = Math.max(1, Math.ceil((total - 2) / pageH));
  stage.remove();               // `rep` stays intact inside the detached stage
  return { doc, rep, pageH, pages, g, running, coverH };
}

// One finished A4 sheet: the slice of the report that belongs on page k,
// inside the page margins, with the page-number footer underneath.
export function makePdfSheet(ctx, k, doc = ctx.doc){
  const g = ctx.g;
  const sheet = doc.createElement('div');
  sheet.className = 'pdf-sheet';
  sheet.style.width = g.pageWmm + 'mm';
  sheet.style.height = g.pageHmm + 'mm';

  const add = (className, css, html = '') => {
    const el = doc.createElement('div');
    el.className = className;
    el.style.cssText = css;
    el.innerHTML = html;
    sheet.appendChild(el);
    return el;
  };
  const sides = `left:${g.ml}mm;right:${g.mr}mm;`;
  const isCover = k === 0;
  if(isCover) add('pdf-sheet-band', `height:calc(${g.mt}mm + ${ctx.coverH}px);`);

  const clip = add('pdf-sheet-clip', `left:${g.ml}mm;top:${g.mt}mm;width:${g.innerWmm}mm;` +
    `height:calc(${g.innerHmm}mm - ${PDF_EDGE_GAP_PX}px);`);
  const body = ctx.rep.cloneNode(true);
  body.style.marginTop = (-k * ctx.pageH) + 'px';
  clip.appendChild(body);

  const head = add('pdf-sheet-head' + (isCover ? ' pdf-sheet-head--cover' : ''), sides,
    `<span>${isCover ? logoMark() : logoTile({ size: 20 })}TDA Accounting</span><span></span>`);
  head.lastChild.textContent = isCover ? translate('Personal Financial Statement') : ctx.running;

  const foot = add('pdf-sheet-foot', sides, '<span></span><span></span>');
  foot.firstChild.textContent = translate('Confidential');
  foot.lastChild.textContent = translate(`Page ${k + 1} of ${ctx.pages}`);
  return sheet;
}
