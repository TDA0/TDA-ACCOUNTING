import { MAX_RECEIPT_IMAGE_SOURCE_BYTES, MAX_RECEIPT_PDF_BYTES, RECEIPT_IMAGE_MAX_DIM, state } from '../../state.js';
import { $, setButtonText } from '../../utils/format.js';
import { escapeHtml, safeDataUrl } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { play } from '../../components/motion.js';
import { icon } from '../../icons/icons.js';
import { showEntry } from './entry-summary.js';
import { photoCanvas } from '../../utils/photo-canvas.js';

// ---------- receipt attachments (add/edit entry form) ----------
// Images are downscaled + re-encoded as JPEG (same idea as the profile
// photo) so a phone photo doesn't blow past the per-key size limits of
// whichever storage backend is active. PDFs can't be re-encoded client
// side, so they're capped smaller and stored as-is.
function readReceiptFile(file){
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
  return new Promise((resolve, reject)=>{
    if(isPdf){
      const reader = new FileReader();
      reader.onload = (e)=> resolve({ name: file.name || 'receipt.pdf', type: 'application/pdf', size: file.size, dataUrl: e.target.result });
      reader.onerror = ()=> reject(new Error('read-failed'));
      reader.readAsDataURL(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = (e)=>{
      const img = new Image();
      img.onload = ()=>{
        const scale = Math.min(1, RECEIPT_IMAGE_MAX_DIM / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const { canvas, ctx } = photoCanvas(w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        resolve({ name: file.name || 'receipt.jpg', type: 'image/jpeg', size: Math.round(dataUrl.length * 0.75), dataUrl });
      };
      img.onerror = ()=> reject(new Error('image-decode-failed'));
      img.src = e.target.result;
    };
    reader.onerror = ()=> reject(new Error('read-failed'));
    reader.readAsDataURL(file);
  });
}
// A file takes a moment to be read. What is saved meanwhile waits for it, and
// a file that is ready after the form moved on to something else is dropped.
let reading = null;
export const receiptReady = async () => (reading ? reading : true);
export function renderReceiptField(){
  reading = null;
  const receipt = state.currentReceipt;
  setButtonText($('f-receipt-attach-label'), receipt ? 'Replace receipt' : 'Attach receipt');
  $('f-receipt-name').textContent = receipt ? receipt.name || 'receipt' : '';
  $('f-receipt-name').hidden = !receipt;
  $('f-receipt-hint').hidden = !!receipt;
  $('btn-receipt-view').hidden = !receipt;
  $('btn-receipt-remove').hidden = !receipt;
  const photo = receipt && !isPdfReceipt(receipt) ? safeDataUrl(receipt.dataUrl) : '';
  $('f-receipt-picture').innerHTML = photo ? `<img alt="" src="${escapeHtml(photo)}">` : icon(receipt ? 'note' : 'camera');
  $('f-receipt-drop').classList.toggle('is-filled', !!receipt);
  showEntry();
}
const isPdfReceipt = (receipt) => (receipt.type || '').includes('pdf') || /\.pdf$/i.test(receipt.name || '');
let pdfUrl = '';
function closePdf(){
  if(pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl = '';
}
function pdfBlob(dataUrl){
  const text = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  return new Blob([Uint8Array.from(text, c => c.charCodeAt(0))], { type: 'application/pdf' });
}
export function openReceiptViewer(receipt){
  $('receipt-view-name').textContent = receipt.name || 'Receipt';
  const isPdf = isPdfReceipt(receipt);
  const body = $('receipt-view-body');
  const src = safeDataUrl(receipt.dataUrl);
  // Always handed over as a PDF, whatever the saved file says it is, so a
  // disguised web page can never run. (A sandboxed frame would be safe as
  // well, but browsers refuse to show PDFs in one.)
  closePdf();
  if(isPdf && src) pdfUrl = URL.createObjectURL(pdfBlob(src));
  body.innerHTML = isPdf && pdfUrl
    ? `<iframe src="${pdfUrl}" title="Receipt PDF"></iframe>`
    : `<img src="${escapeHtml(src)}" alt="Receipt">`;
  const dl = $('receipt-view-download');
  dl.href = src;
  dl.setAttribute('download', receipt.name || 'receipt');
  openModal('modal-receipt-view');
}

async function attachReceipt(file){
  const isImageType = file.type.startsWith('image/');
  const isImageExt = /\.(png|jpe?g|gif|webp|bmp|heic|heif|avif|tiff?)$/i.test(file.name || '');
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
  if(!isImageType && !isImageExt && !isPdf){ toast('Attach a photo, image, or PDF', true); return; }
  const limit = isPdf ? MAX_RECEIPT_PDF_BYTES : MAX_RECEIPT_IMAGE_SOURCE_BYTES;
  if(file.size > limit){ toast(isPdf ? 'That PDF is too large — max 3MB' : 'That image is too large — max 8MB', true); return; }
  const job = readReceiptFile(file);
  const mine = job.then(() => true, () => false);
  reading = mine;
  try{
    const receipt = await job;
    if(reading !== mine) return;
    state.currentReceipt = receipt;
    renderReceiptField();
    play($('f-receipt-picture'), [{ opacity: 0, scale: 0.5 }, {}]);
    toast('Receipt attached — save the entry to keep it');
  }catch(e){
    if(reading !== mine) return;
    reading = null;
    toast('Could not read that file — try a different one', true);
  }
}

export function setupReceipts() {
  renderReceiptField();
  $('f-receipt-input').addEventListener('change', (ev)=>{
    const file = ev.target.files[0];
    if(file) attachReceipt(file);
    ev.target.value = '';
  });
  // On a computer, a file can also be dropped here.
  const drop = $('f-receipt-drop');
  const over = (isOver) => drop.classList.toggle('is-over', isOver);
  drop.addEventListener('dragover', (ev)=>{ if(ev.dataTransfer.types.includes('Files')){ ev.preventDefault(); over(true); } });
  drop.addEventListener('dragleave', (ev)=>{ if(!drop.contains(ev.relatedTarget)) over(false); });
  drop.addEventListener('drop', (ev)=>{
    ev.preventDefault();
    over(false);
    if(ev.dataTransfer.files[0]) attachReceipt(ev.dataTransfer.files[0]);
  });
  $('btn-receipt-remove').addEventListener('click', ()=>{
    state.currentReceipt = null;
    renderReceiptField();
  });
  $('btn-receipt-view').addEventListener('click', ()=>{
    if(state.currentReceipt) openReceiptViewer(state.currentReceipt);
  });
  $('modal-receipt-view-close').addEventListener('click', ()=> closeModal('modal-receipt-view'));
  $('receipt-view-close-btn').addEventListener('click', ()=> closeModal('modal-receipt-view'));
}
