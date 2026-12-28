// One page of the PDF on the whole screen, to zoom into anywhere. The page is the same
// A4 sheet the PDF is drawn from, not its picture, so it stays sharp however close.
import { closeOnBack } from '../../components/back-button.js';
import { play, slideIn } from '../../components/motion.js';
import { state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { createPdfFrame, makePdfSheet, pdfFontsReady } from './pdf.js';
import { fitWhole, held, moved, zoomed } from './zoom.js';

const MM_PX = 96 / 25.4;
const CLOSER = 2.5; // what a double tap zooms in by

let report = null;     // what layoutPdfReport returned
let frame = null;      // the frame the sheets are shown in, made when first needed
let sheetJob = 0;
let view = null;       // { scale, x, y }: where the page is on the stage
let shownPage = 0;
let stopBack = null;
let glide = 0;           // the page still moving after the finger let go
let turnPage = () => {};

const isOpen = () => !$('page-viewer').hidden;
const isRtl = () => document.documentElement.dir === 'rtl';
const paper = () => ({ w: report.g.pageWmm * MM_PX, h: report.g.pageHmm * MM_PX });
const stage = () => ({ w: $('viewer-stage').clientWidth, h: $('viewer-stage').clientHeight });
const whole = () => fitWhole(paper(), stage());
const isWhole = () => view.scale <= whole().scale * 1.01;

// ---------- where the page is ----------
const css = (v) => `translate(${v.x}px, ${v.y}px) scale(${v.scale})`;
let resting = 0;
function place(next, { smooth = false } = {}){
  const page = $('viewer-page'), from = page.style.transform;
  view = next;
  page.getAnimations().forEach(a => a.cancel());
  page.classList.add('is-moving');
  page.style.transform = css(view);
  if(smooth) play(page, [{ transform: from }, { transform: css(view) }], { duration: 260 });
  clearTimeout(resting);
  resting = setTimeout(() => page.classList.remove('is-moving'), smooth ? 300 : 140);
  const percent = Math.round(view.scale / whole().scale * 100);
  $('viewer-whole').textContent = percent + '%';
  $('viewer-stage').classList.toggle('is-near', !isWhole());
  $('viewer-out').disabled = isWhole();
}
const settle = () => place(held(view, paper(), stage()), { smooth: true });
/* Zooms by a factor and keeps the given spot of the stage where it is. */
function zoomBy(factor, spot, smooth = true){
  const { w, h } = stage(), around = spot || { x: w / 2, y: h / 2 };
  cancelAnimationFrame(glide);
  place(held(zoomed(view, factor, around), paper(), stage(), { spot: around }), { smooth });
}
function showWhole(smooth = true){
  cancelAnimationFrame(glide);
  place(whole(), { smooth });
}

// ---------- what the page shows ----------
/* The report the preview was built from. */
export function setViewerReport(ctx){
  report = ctx;
  frame?.remove();
  frame = null;
}
async function showSheet(){
  const job = ++sheetJob, n = state.pdfPageNum;
  const alive = () => job === sheetJob && isOpen();
  const { w, h } = paper(), page = $('viewer-page');
  page.style.width = w + 'px';
  page.style.height = h + 'px';
  if(!frame){
    const made = await createPdfFrame(report.g, page);
    if(!alive()){ made.remove(); return; }
    frame = made;
    frame.style.cssText = 'visibility:hidden';
    const root = frame.contentDocument.documentElement;
    root.dir = document.documentElement.dir;
    root.lang = document.documentElement.lang;
    root.dataset.viewer = '';
    root.style.cssText = 'overflow:hidden;scrollbar-gutter:auto';
  }
  const doc = frame.contentDocument;
  doc.body.replaceChildren(makePdfSheet(report, n - 1, doc));
  await pdfFontsReady(doc);
  if(alive()) frame.style.visibility = '';
}
/* The preview shows another page, or its picture is ready now. */
export function viewerFollows(turn = 0){
  if(!isOpen() || !report) return;
  const n = state.pdfPageNum, src = state.pdfPages[n - 1], img = $('viewer-img');
  if(src) img.src = src; else img.removeAttribute('src');
  if(shownPage === n) return;
  shownPage = n;
  $('viewer-page').setAttribute('aria-label', `Report page ${n} of ${state.pdfTotalPages}`);
  $('viewer-label').textContent = `Page ${n} / ${state.pdfTotalPages}`;
  $('viewer-prev').disabled = n <= 1;
  $('viewer-next').disabled = n >= state.pdfTotalPages;
  if(frame) frame.style.visibility = 'hidden'; // the picture stands in until the sheet is there
  showWhole(false);
  if(turn) slideIn($('viewer-turn'), isRtl() ? -turn : turn);
  showSheet();
}

// ---------- opening and closing ----------
export function openPageViewer(){
  if(isOpen() || !report) return;
  const viewer = $('page-viewer');
  viewer.hidden = false;
  document.body.classList.add('viewer-open');
  $('main-app').inert = true;
  shownPage = 0;
  viewerFollows();
  play(viewer, [{ opacity: 0, scale: 0.96 }, {}], { duration: 280 });
  $('viewer-close').focus({ preventScroll: true });
  stopBack = closeOnBack(closePageViewer);
  // Hides the phone's own bars too. iPhones can't, there it fills the browser's window.
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => { if(!isOpen()) leaveFullScreen(); }, () => {});
}
const leaveFullScreen = () => { if(document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
/* Says whether there was one to close, for the Back button. */
export function closePageViewer(){
  if(!isOpen()) return false;
  $('page-viewer').hidden = true;
  document.body.classList.remove('viewer-open');
  $('main-app').inert = false;
  cancelAnimationFrame(glide);
  stopBack?.();
  leaveFullScreen();
  $('btn-pdf-zoom').focus({ preventScroll: true });
  return true;
}

// ---------- fingers and mouse ----------
function followFingers(){
  const box = $('viewer-stage'), fingers = new Map();
  let start = null, lastTap = null, speed = { x: 0, y: 0 };
  const spotOf = (e) => { const r = box.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const grip = () => {
    const [a, b = a] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  box.addEventListener('pointerdown', (e) => {
    if(e.button) return;
    cancelAnimationFrame(glide);
    box.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, spotOf(e));
    speed = { x: 0, y: 0 };
    if(fingers.size === 1) start = { ...spotOf(e), whole: isWhole(), far: false };
    else start.pinched = true;
  });
  box.addEventListener('pointermove', (e) => {
    if(!fingers.has(e.pointerId)) return;
    const before = grip();
    fingers.set(e.pointerId, spotOf(e));
    const now = grip(), by = { x: now.x - before.x, y: now.y - before.y };
    if(fingers.size > 1){
      const closer = zoomed(view, now.gap / (before.gap || now.gap || 1), before);
      place(held(moved(closer, by), paper(), stage(), { spot: now, loose: true }));
      return;
    }
    start.far ||= Math.hypot(now.x - start.x, now.y - start.y) > 8;
    if(!start.far) return;
    if(start.whole && !start.pinched) place(moved(view, { x: by.x, y: 0 })); // on its way to the next page
    else {
      place(held(moved(view, by), paper(), stage()));
      speed = { x: speed.x * 0.6 + by.x * 0.4, y: speed.y * 0.6 + by.y * 0.4, at: e.timeStamp };
    }
  });
  const lift = (e) => {
    if(!fingers.delete(e.pointerId) || fingers.size) return;
    const spot = spotOf(e), at = e.timeStamp;
    if(e.type === 'pointercancel' || start.pinched) return settle();
    if(!start.far){
      const twice = lastTap && at - lastTap.at < 320 && Math.hypot(spot.x - lastTap.x, spot.y - lastTap.y) < 40;
      lastTap = twice ? null : { ...spot, at };
      if(twice && isWhole()) zoomBy(CLOSER, spot); else if(twice) showWhole();
      return;
    }
    if(start.whole){
      const across = spot.x - start.x, page = state.pdfPageNum;
      if(Math.abs(across) > 50) turnPage(page + ((across < 0) !== isRtl() ? 1 : -1));
      if(page === state.pdfPageNum) settle();
      return;
    }
    if(at - speed.at < 60) slideOn();
  };
  /* Let go in the middle of a move: the page glides to a stop. */
  function slideOn(){
    if(matchMedia('(prefers-reduced-motion: reduce)').matches || Math.hypot(speed.x, speed.y) < 0.6) return;
    speed = { x: speed.x * 0.94, y: speed.y * 0.94 };
    place(held(moved(view, speed), paper(), stage()));
    glide = requestAnimationFrame(slideOn);
  }
  box.addEventListener('pointerup', lift);
  box.addEventListener('pointercancel', lift);
  box.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), spotOf(e), false);
  }, { passive: false });
}

export function setupPageViewer(turnTo){
  turnPage = turnTo;
  $('viewer-close').addEventListener('click', closePageViewer);
  $('viewer-prev').addEventListener('click', () => turnTo(state.pdfPageNum - 1));
  $('viewer-next').addEventListener('click', () => turnTo(state.pdfPageNum + 1));
  $('viewer-in').addEventListener('click', () => zoomBy(1.6));
  $('viewer-out').addEventListener('click', () => zoomBy(1 / 1.6));
  $('viewer-whole').addEventListener('click', () => showWhole());
  followFingers();
  // Back, or a swipe from the top, leaves the full screen: the viewer goes with it.
  document.addEventListener('fullscreenchange', () => { if(!document.fullscreenElement) closePageViewer(); });
  document.addEventListener('keydown', (e) => {
    if(!isOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
    if(e.key === 'Escape') closePageViewer();
    if(e.key === '+' || e.key === '=') zoomBy(1.6);
    if(e.key === '-') zoomBy(1 / 1.6);
    if(e.key === '0') showWhole();
  });
  // The phone is turned, or the browser's bars go: a whole page stays whole.
  let before = null;
  new ResizeObserver(() => {
    if(!isOpen() || !view) return;
    const was = before;
    before = stage();
    const fitted = was && view.scale <= fitWhole(paper(), was).scale * 1.01;
    place(!was || fitted ? whole() : held(view, paper(), stage()));
  }).observe($('viewer-stage'));
}
