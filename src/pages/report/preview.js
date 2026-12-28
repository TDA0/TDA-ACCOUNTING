import { waitOn } from '../../components/loading.js';
import { closeOnBack } from '../../components/back-button.js';
import { play, scrollStyle, slideIn } from '../../components/motion.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { toast } from '../../components/toast.js';
import { lastReportName } from './report.js';
import { PDF_DL_LABEL, PDF_JPEG_QUALITY, createPdfFrame, layoutPdfReport, makePdfSheet, nextFrame, pdfCanvasScale, pdfGeometry } from './pdf.js';

const isShown = () => $('pdf-preview-wrap').getClientRects().length > 0;
const isRtl = () => document.documentElement.dir === 'rtl';

// ---------- preview pager ----------
/* Shows a page. turn is 1 for a later page and -1 for an earlier one: the page comes
   in from the side the reader turns from. */
function showPdfPage(n, turn = 0){
  state.pdfPageNum = Math.min(Math.max(1, n), Math.max(1, state.pdfTotalPages));
  const img = $('pdf-page-img'), pending = $('pdf-page-pending');
  const src = state.pdfPages[state.pdfPageNum - 1];
  if(src){
    const waited = img.style.display === 'none';
    if(img.getAttribute('src') !== src) img.src = src;
    img.alt = 'Report page ' + state.pdfPageNum + ' of ' + state.pdfTotalPages;
    img.style.display = 'block';
    pending.style.display = 'none';
    // Moved once the picture is ready, so the old page never slides in first.
    if(waited || turn) img.decode().catch(() => {}).then(() => {
      if(img.getAttribute('src') !== src) return;
      if(waited) play(img, [{ opacity: 0, translate: '0 18px', scale: 0.98 }, {}], { duration: 460 });
      else slideIn(img, isRtl() ? -turn : turn);
    });
  } else {
    img.removeAttribute('src');
    img.style.display = 'none';
    pending.style.display = 'grid';
  }
  const label = 'Page ' + state.pdfPageNum + ' / ' + state.pdfTotalPages;
  if($('pdf-page-label').dataset.words !== label) $('pdf-page-label').textContent = $('pdf-page-label').dataset.words = label;
  $('btn-pdf-prev').disabled = state.pdfPageNum <= 1;
  $('btn-pdf-next').disabled = state.pdfPageNum >= state.pdfTotalPages;
  markPdfThumb();
}
function turnTo(n){
  const page = Math.min(Math.max(1, n), state.pdfTotalPages);
  if(page === state.pdfPageNum) return;
  $('pdf-pages-wrap').scrollTop = 0;
  showPdfPage(page, page > state.pdfPageNum ? 1 : -1);
}

// Page thumbnails + "N pages · A4 Portrait" caption under the preview. The small
// pictures are drawn once, so a long report stays light on a phone.
function layOutThumbs(landscape){
  const box = $('pdf-thumbs');
  box.replaceChildren(...Array.from({ length: state.pdfTotalPages }, (_, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pdf-thumb pending' + (landscape ? ' land' : '');
    b.setAttribute('aria-label', 'Go to page ' + (i + 1));
    const n = document.createElement('span'); n.className = 'tn'; n.textContent = i + 1; b.appendChild(n);
    b.addEventListener('click', () => turnTo(i + 1));
    return b;
  }));
  $('pdf-meta').textContent = state.pdfTotalPages + (state.pdfTotalPages === 1 ? ' page' : ' pages') + ' · A4 ' + (landscape ? 'Landscape' : 'Portrait');
}
function drawThumb(k, page){
  const b = $('pdf-thumbs').children[k], small = document.createElement('canvas');
  small.width = 200;
  small.height = Math.round(200 * page.height / page.width);
  const pen = small.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(page, 0, 0, small.width, small.height);
  b.classList.remove('pending');
  b.prepend(small);
  play(small, [{ opacity: 0, scale: 0.9 }, {}], { duration: 360 });
}
function markPdfThumb(){
  const box = $('pdf-thumbs');
  [...box.children].forEach((b, i) => {
    const on = i === state.pdfPageNum - 1;
    b.classList.toggle('on', on);
    if(on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  // Only the row of thumbnails moves. scrollIntoView would also pull the whole page back here.
  const on = box.children[state.pdfPageNum - 1]?.getBoundingClientRect(), row = box.getBoundingClientRect();
  if(!on || (on.left >= row.left && on.right <= row.right)) return;
  box.scrollBy({ left: on.left + on.width / 2 - row.left - row.width / 2, behavior: scrollStyle() });
}

// ---------- preview enlarge / minimize ----------
const pdfZoomBtn = $('btn-pdf-zoom');
let stopBack = null;
function setPdfZoom(on){
  const wrap = $('pdf-preview-wrap');
  if(wrap.classList.contains('pdf-zoomed') === on) return;
  wrap.classList.toggle('pdf-zoomed', on);
  document.body.classList.toggle('pdf-zoom-lock', on);
  pdfZoomBtn.innerHTML = icon(on ? 'close' : 'expand');
  pdfZoomBtn.setAttribute('aria-label', on ? 'Minimize preview' : 'Enlarge preview');
  pdfZoomBtn.title = on ? 'Minimize' : 'Enlarge';
  $('pdf-pages-wrap').scrollTop = 0;
  play(wrap, [{ opacity: on ? 0 : 0.4, scale: on ? 0.96 : 1.02 }, {}], { duration: 300 });
  stopBack?.();
  stopBack = on ? closeOnBack(() => setPdfZoom(false)) : null;
}
/* For the Back button of browsers without CloseWatcher. Says whether there was one to close. */
export function closeEnlargedPreview(){
  const open = $('pdf-preview-wrap').classList.contains('pdf-zoomed');
  setPdfZoom(false);
  return open;
}

// ---------- button states ----------
let pdfButtonReady = () => {}; // puts the button that builds the PDF back
function setPdfDownloadBusy(label, building = true){
  const dl = $('btn-download-pdf');
  dl.removeAttribute('href');
  dl.classList.add('is-busy');
  dl.setAttribute('aria-disabled', 'true');
  dl.setAttribute('aria-busy', String(building));
  dl.textContent = label;
  $('btn-print-from-preview').disabled = true;
}
function showPagesDone(done, total){
  setPdfDownloadBusy(`Preparing PDF… ${done}/${total}`);
  $('btn-download-pdf').style.setProperty('--done', done / total);
  $('pdf-page-pending').style.setProperty('--done', done / total);
}
function setPdfDownloadReady(url, name){
  const dl = $('btn-download-pdf');
  dl.href = url;
  dl.download = name;
  dl.classList.remove('is-busy');
  dl.removeAttribute('aria-disabled');
  dl.removeAttribute('aria-busy');
  dl.innerHTML = icon('download') + PDF_DL_LABEL;
  $('btn-print-from-preview').disabled = false;
  play(dl, [{ scale: 1 }, { scale: 1.05 }, { scale: 1 }], { duration: 420 });
}

// ---------- printing the PDF ----------
// Prints the pages of the preview, so the paper is the same as the file.
async function printPdf(){
  const landscape = $('pdf-thumbs').firstChild?.classList.contains('land');
  const box = document.createElement('div');
  box.className = 'print-pages';
  box.setAttribute('aria-hidden', 'true');
  box.append(...state.pdfPages.map(src => Object.assign(document.createElement('img'), { src, alt: '' })));
  const paper = document.createElement('style');
  paper.textContent = `@page{ size:A4 ${landscape ? 'landscape' : 'portrait'}; margin:0; @bottom-center{ content:none; } }`;
  document.head.append(paper);
  document.body.append(box);
  document.documentElement.classList.add('prints-pdf');
  const tidy = () => {
    box.remove();
    paper.remove();
    document.documentElement.classList.remove('prints-pdf');
  };
  await Promise.all([...box.children].map(img => img.decode().catch(() => {})));
  // Phones go on while the print window is open, and some say it closed a moment too soon.
  window.addEventListener('afterprint', () => setTimeout(tidy, 1000), { once: true });
  window.print();
}

// Something couldn't be loaded: nothing may run on partial data, so the
// app stays covered until a retry has loaded everything.
export function waitForLoadRetry(){
  $('main-app').inert = true;
  $('load-error-screen').style.display = 'grid';
  $('load-error-retry').focus();
  return new Promise(resolve => {
    $('load-error-retry').addEventListener('click', ()=>{
      $('load-error-screen').style.display = 'none';
      $('main-app').inert = false;
      resolve();
    }, { once: true });
  });
}

// ---------- building ----------
function forgetPages(){
  state.pdfPages.forEach(url => URL.revokeObjectURL(url));
  state.pdfPages = [];
  if(state.pdfBlobUrl) URL.revokeObjectURL(state.pdfBlobUrl);
  state.pdfBlobUrl = null;
}
const pictureOf = (canvas) => new Promise((done, failed) => {
  canvas.toBlob(blob => blob ? done(blob) : failed(new Error('the page could not be drawn')), 'image/jpeg', PDF_JPEG_QUALITY);
});

async function buildPdf(){
  const el = document.querySelector('#reportOutput .report-doc');
  if(!el){ toast('Generate a report first', true); return; }
  const job = ++state.pdfJob;
  const alive = () => job === state.pdfJob;
  pdfButtonReady();
  pdfButtonReady = waitOn($('btn-pdf'), 'Preparing PDF…');
  let jsPDF, html2canvas;
  try{
    [{ jsPDF }, { default: html2canvas }] = await Promise.all([import('jspdf'), import('html2canvas')]);
  }catch(e){
    if(!alive()) return;
    toast('PDF engine failed to load — check your connection', true);
    pdfButtonReady();
    return;
  }
  if(!alive()) return;

  const g = pdfGeometry($('rep-orientation').value === 'landscape');
  let frame = null;
  try{
    frame = await createPdfFrame(g);
    const ctx = await layoutPdfReport(frame, el, g);
    if(!alive()) return;

    // Fresh preview state; the pages fill in one by one as they are drawn.
    forgetPages();
    state.pdfTotalPages = ctx.pages;
    const wrap = $('pdf-preview-wrap'), opening = !isShown();
    wrap.style.display = 'block';
    $('pdf-pages-wrap').style.display = 'block';
    document.querySelector('.pdf-pager-toolbar').style.display = 'flex';
    $('pdf-fallback-note').style.display = 'none';
    layOutThumbs(g.landscape);
    showPdfPage(1);
    showPagesDone(0, ctx.pages);
    // Shown from the first moment, so the coin is seen at work.
    if(opening){
      play(wrap, [{ opacity: 0, translate: '0 24px' }, {}], { duration: 420 });
      wrap.scrollIntoView({behavior:scrollStyle(), block:'start'});
    }

    const orient = g.landscape ? 'landscape' : 'portrait';
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: orient, compress: true });
    try{ pdf.setProperties({ title: lastReportName, creator: 'TDA Accounting' }); }catch(_e){}

    for(let k = 0; k < ctx.pages; k++){
      const sheet = makePdfSheet(ctx, k);
      ctx.doc.body.appendChild(sheet);
      frame.style.height = g.framePxH + 'px';
      void sheet.offsetHeight;
      await nextFrame();
      const imgs = Array.from(sheet.querySelectorAll('img'));
      await Promise.all(imgs.map(i => (i.decode ? i.decode().catch(()=>{}) : Promise.resolve())));
      const canvas = await html2canvas(sheet, {
        scale: pdfCanvasScale(ctx.pages), useCORS: true, backgroundColor: '#ffffff', logging: false,
        windowWidth: g.framePxW, windowHeight: g.framePxH, scrollX: 0, scrollY: 0
      });
      sheet.remove();
      if(!alive()) return;
      const picture = await pictureOf(canvas);
      const bytes = new Uint8Array(await picture.arrayBuffer());
      if(!alive()) return;

      if(k > 0) pdf.addPage('a4', orient);
      pdf.addImage(bytes, 'JPEG', 0, 0, g.pageWmm, g.pageHmm, undefined, 'FAST');
      state.pdfPages[k] = URL.createObjectURL(picture);
      drawThumb(k, canvas);
      canvas.width = canvas.height = 0;
      if(state.pdfPageNum === k + 1) showPdfPage(k + 1);
      showPagesDone(k + 1, ctx.pages);
    }

    state.pdfBlobUrl = URL.createObjectURL(pdf.output('blob'));
    setPdfDownloadReady(state.pdfBlobUrl, lastReportName + '.pdf');
    toast('PDF ready — ' + ctx.pages + (ctx.pages === 1 ? ' page' : ' pages'));
  }catch(err){
    console.error('PDF build failed', err);
    if(alive()){
      $('pdf-preview-wrap').style.display = 'block';
      if(!state.pdfPages.length){
        $('pdf-pages-wrap').style.display = 'none';
        document.querySelector('.pdf-pager-toolbar').style.display = 'none';
        $('pdf-thumbs').replaceChildren();
        $('pdf-meta').textContent = '';
        $('pdf-fallback-note').style.display = 'block';
      }
      setPdfDownloadBusy('Download unavailable', false);
      toast('Could not build the PDF', true);
    }
  }finally{
    frame?.remove();
    if(alive()) pdfButtonReady();
  }
}

export function setupPreview() {
  $('btn-pdf-prev').addEventListener('click', ()=> turnTo(state.pdfPageNum - 1));
  $('btn-pdf-next').addEventListener('click', ()=> turnTo(state.pdfPageNum + 1));

  // Swipe on the preview to turn pages (only when the page isn't scrolled sideways).
  // In Arabic the next page is on the left.
  (function(){
    const w = $('pdf-pages-wrap'); let sx = 0, sy = 0, on = false;
    w.addEventListener('touchstart', e => { if(e.touches.length !== 1){ on = false; return; } sx = e.touches[0].clientX; sy = e.touches[0].clientY; on = true; }, {passive:true});
    w.addEventListener('touchend', e => {
      if(!on) return; on = false;
      const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if(w.scrollWidth > w.clientWidth + 2) return;
      if(Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) turnTo(state.pdfPageNum + ((dx < 0) !== isRtl() ? 1 : -1));
    }, {passive:true});
  })();

  // Arrow keys flip pages while the preview is open (ignored when typing in a field).
  document.addEventListener('keydown', (e) => {
    if(e.altKey || e.ctrlKey || e.metaKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    if(!isShown() || document.querySelector('.modal-overlay.open') || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    turnTo(state.pdfPageNum + ((e.key === 'ArrowRight') !== isRtl() ? 1 : -1));
  });
  pdfZoomBtn.addEventListener('click', ()=> setPdfZoom(!$('pdf-preview-wrap').classList.contains('pdf-zoomed')));
  document.addEventListener('keydown', (e)=>{ if(e.key === 'Escape') setPdfZoom(false); });

  // Starting a new report (or a new build) cancels one that is still running.
  $('btn-generate').addEventListener('click', ()=>{
    state.pdfJob++;
    pdfButtonReady();
  });
  $('btn-pdf').addEventListener('click', buildPdf);
  // The preview follows the page orientation. Everything else needs a new report.
  $('rep-orientation').addEventListener('change', ()=>{ if(isShown()) buildPdf(); });
  $('btn-print-from-preview').addEventListener('click', printPdf);
}
