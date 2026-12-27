import { MAX_RECEIPT_IMAGE_SOURCE_BYTES, MAX_RECEIPT_PDF_BYTES, RECEIPT_IMAGE_MAX_DIM, state } from '../../state.js';
import { $, setButtonText } from '../../utils/format.js';
import { escapeHtml, safeDataUrl } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { closeModal, openModal } from '../../components/dialogs.js';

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
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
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
export function renderReceiptField(){
  const label = $('f-receipt-attach-label');
  const nameEl = $('f-receipt-name');
  const viewBtn = $('btn-receipt-view');
  const removeBtn = $('btn-receipt-remove');
  if(state.currentReceipt){
    setButtonText(label, 'Replace receipt');
    nameEl.textContent = state.currentReceipt.name || 'Receipt';
    nameEl.style.display = 'inline-block';
    viewBtn.style.display = 'inline-block';
    removeBtn.style.display = 'inline-block';
  } else {
    setButtonText(label, 'Attach receipt');
    nameEl.textContent = '';
    nameEl.style.display = 'none';
    viewBtn.style.display = 'none';
    removeBtn.style.display = 'none';
  }
}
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
  const isPdf = (receipt.type || '').includes('pdf') || /\.pdf$/i.test(receipt.name || '');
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

export function setupReceipts() {
  $('f-receipt-input').addEventListener('change', async (ev)=>{
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if(!file) return;
    const isImageType = file.type.startsWith('image/');
    const isImageExt = /\.(png|jpe?g|gif|webp|bmp|heic|heif|avif|tiff?)$/i.test(file.name || '');
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
    if(!isImageType && !isImageExt && !isPdf){ toast('Attach a photo, image, or PDF', true); return; }
    const limit = isPdf ? MAX_RECEIPT_PDF_BYTES : MAX_RECEIPT_IMAGE_SOURCE_BYTES;
    if(file.size > limit){ toast(isPdf ? 'That PDF is too large — max 3MB' : 'That image is too large — max 8MB', true); return; }
    try{
      state.currentReceipt = await readReceiptFile(file);
      renderReceiptField();
      toast('Receipt attached — save the entry to keep it');
    }catch(e){
      toast('Could not read that file — try a different one', true);
    }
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
