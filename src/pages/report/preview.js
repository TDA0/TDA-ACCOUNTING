import { waitOn } from '../../components/loading.js';
import { scrollStyle } from '../../components/motion.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { toast } from '../../components/toast.js';
import { lastReportName } from './report.js';
import { PDF_DL_LABEL, PDF_JPEG_QUALITY, createPdfFrame, layoutPdfReport, makePdfSheet, nextFrame, pdfCanvasScale, pdfGeometry } from './pdf.js';

// ---------- preview pager ----------
function showPdfPage(n){
  state.pdfPageNum = Math.min(Math.max(1, n), Math.max(1, state.pdfTotalPages));
  const img = $('pdf-page-img'), pending = $('pdf-page-pending');
  const src = state.pdfPages[state.pdfPageNum - 1];
  if(src){
    if(img.getAttribute('src') !== src) img.src = src;
    img.alt = 'Report page ' + state.pdfPageNum + ' of ' + state.pdfTotalPages;
    img.style.display = 'block';
    pending.style.display = 'none';
  } else {
    img.removeAttribute('src');
    img.style.display = 'none';
    pending.style.display = 'grid';
  }
  $('pdf-page-label').textContent = 'Page ' + state.pdfPageNum + ' / ' + state.pdfTotalPages;
  $('btn-pdf-prev').disabled = state.pdfPageNum <= 1;
  $('btn-pdf-next').disabled = state.pdfPageNum >= state.pdfTotalPages;
  renderPdfThumbs();
}
// Page thumbnails + "N pages · A4 Portrait" caption under the preview.
function renderPdfThumbs(){
  const box = $('pdf-thumbs'), meta = $('pdf-meta');
  if(!box) return;
  const land = $('rep-orientation').value === 'landscape';
  box.textContent = '';
  for(let i = 1; i <= state.pdfTotalPages; i++){
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pdf-thumb' + (land ? ' land' : '') + (i === state.pdfPageNum ? ' on' : '') + (state.pdfPages[i - 1] ? '' : ' pending');
    b.setAttribute('aria-label', 'Go to page ' + i);
    if(state.pdfPages[i - 1]){ const im = document.createElement('img'); im.src = state.pdfPages[i - 1]; im.alt = ''; b.appendChild(im); }
    const n = document.createElement('span'); n.className = 'tn'; n.textContent = i; b.appendChild(n);
    b.addEventListener('click', () => showPdfPage(i));
    box.appendChild(b);
  }
  const cur = box.querySelector('.pdf-thumb.on');
  if(cur && cur.scrollIntoView){ try{ cur.scrollIntoView({block:'nearest', inline:'nearest'}); }catch(_e){} }
  if(meta) meta.textContent = state.pdfTotalPages ? state.pdfTotalPages + (state.pdfTotalPages === 1 ? ' page' : ' pages') + ' · A4 ' + (land ? 'Landscape' : 'Portrait') : '';
}

// ---------- preview enlarge / minimize ----------
const pdfZoomBtn = $('btn-pdf-zoom');
function setPdfZoom(on){
  $('pdf-preview-wrap').classList.toggle('pdf-zoomed', on);
  document.body.classList.toggle('pdf-zoom-lock', on);
  pdfZoomBtn.innerHTML = icon(on ? 'close' : 'expand');
  pdfZoomBtn.setAttribute('aria-label', on ? 'Minimize preview' : 'Enlarge preview');
  pdfZoomBtn.title = on ? 'Minimize' : 'Enlarge';
  $('pdf-pages-wrap').scrollTop = 0;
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
}
function showPagesDone(done, total){
  setPdfDownloadBusy(`Preparing PDF… ${done}/${total}`);
  $('pdf-page-pending').style.setProperty('--done', done / total);
}
function setPdfDownloadReady(url, name){
  const dl = $('btn-download-pdf');
  dl.href = url;
  dl.download = name;
  dl.classList.remove('is-busy');
  dl.removeAttribute('aria-disabled');
  dl.removeAttribute('aria-busy');
  dl.textContent = PDF_DL_LABEL;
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

export function setupPreview() {
  $('btn-pdf-prev').addEventListener('click', ()=>{ showPdfPage(state.pdfPageNum - 1); });
  $('btn-pdf-next').addEventListener('click', ()=>{ showPdfPage(state.pdfPageNum + 1); });

  // Swipe left/right on the preview to turn pages (only when the page isn't scrolled sideways).
  (function(){
    const w = $('pdf-pages-wrap'); let sx = 0, sy = 0, on = false;
    w.addEventListener('touchstart', e => { if(e.touches.length !== 1){ on = false; return; } sx = e.touches[0].clientX; sy = e.touches[0].clientY; on = true; }, {passive:true});
    w.addEventListener('touchend', e => {
      if(!on) return; on = false;
      const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if(w.scrollWidth > w.clientWidth + 2) return;
      if(Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) showPdfPage(state.pdfPageNum + (dx < 0 ? 1 : -1));
    }, {passive:true});
  })();

  // Arrow keys flip pages while the preview is open (ignored when typing in a field).
  document.addEventListener('keydown', (e) => {
    const w = $('pdf-preview-wrap');
    if(!w || w.style.display === 'none' || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target, tag = t && t.tagName;
    if(tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    if(e.key === 'ArrowRight'){ showPdfPage(state.pdfPageNum + 1); }
    else if(e.key === 'ArrowLeft'){ showPdfPage(state.pdfPageNum - 1); }
  });
  pdfZoomBtn.addEventListener('click', ()=>{
    setPdfZoom(!$('pdf-preview-wrap').classList.contains('pdf-zoomed'));
  });
  document.addEventListener('keydown', (e)=>{
    if(e.key === 'Escape' && $('pdf-preview-wrap').classList.contains('pdf-zoomed')) setPdfZoom(false);
  });

  // Starting a new report (or a new build) cancels one that is still running.
  $('btn-generate').addEventListener('click', ()=>{
    state.pdfJob++;
    pdfButtonReady();
  });

  $('btn-pdf').addEventListener('click', async ()=>{
    const el = document.querySelector('#reportOutput .report-doc');
    if(!el){ toast('Generate a report first', true); return; }
    const job = ++state.pdfJob;
    const alive = () => job === state.pdfJob;
    pdfButtonReady = waitOn($('btn-pdf'), 'Preparing PDF…');
    let jsPDF, html2canvas;
    try{
      [{ jsPDF }, { default: html2canvas }] = await Promise.all([import('jspdf'), import('html2canvas')]);
    }catch(e){
      toast('PDF engine failed to load — check your connection', true);
      pdfButtonReady();
      return;
    }

    const g = pdfGeometry($('rep-orientation').value === 'landscape');
    let frame = null;
    try{
      frame = await createPdfFrame(g);
      const ctx = await layoutPdfReport(frame, el, g);
      if(!alive()) return;

      // Fresh preview state; the pages fill in one by one as they are drawn.
      if(state.pdfBlobUrl){ URL.revokeObjectURL(state.pdfBlobUrl); state.pdfBlobUrl = null; }
      state.pdfPages = [];
      state.pdfTotalPages = ctx.pages;
      $('pdf-preview-wrap').style.display = 'block';
      $('pdf-pages-wrap').style.display = 'block';
      document.querySelector('.pdf-pager-toolbar').style.display = 'flex';
      $('pdf-fallback-note').style.display = 'none';
      showPdfPage(1);
      showPagesDone(0, ctx.pages);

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
        const dataUrl = canvas.toDataURL('image/jpeg', PDF_JPEG_QUALITY);
        canvas.width = canvas.height = 0;

        if(k > 0) pdf.addPage('a4', orient);
        pdf.addImage(dataUrl, 'JPEG', 0, 0, g.pageWmm, g.pageHmm, undefined, 'FAST');
        state.pdfPages[k] = dataUrl;
        renderPdfThumbs();
        if(state.pdfPageNum === k + 1) showPdfPage(k + 1);
        showPagesDone(k + 1, ctx.pages);
        if(k === 0){
          pdfButtonReady();
          $('pdf-preview-wrap').scrollIntoView({behavior:scrollStyle(), block:'start'});
        }
      }

      const blob = pdf.output('blob');
      state.pdfBlobUrl = URL.createObjectURL(blob);
      setPdfDownloadReady(state.pdfBlobUrl, lastReportName + '.pdf');
      toast('PDF ready — ' + ctx.pages + (ctx.pages === 1 ? ' page' : ' pages'));
    }catch(err){
      console.error('PDF build failed', err);
      if(alive()){
        if(!state.pdfPages.length){
          $('pdf-pages-wrap').style.display = 'none';
          document.querySelector('.pdf-pager-toolbar').style.display = 'none';
          $('pdf-fallback-note').style.display = 'block';
        }
        setPdfDownloadBusy('Download unavailable', false);
        toast('Could not build the PDF', true);
      }
    }finally{
      if(frame && frame.parentNode) frame.parentNode.removeChild(frame);
      if(alive()){
        pdfButtonReady();
      }
    }
  });
}
