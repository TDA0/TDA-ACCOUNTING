import { state } from '../../state.js';
import { MAX_RECEIPT_IMAGE_SOURCE_BYTES, MAX_RECEIPT_PDF_BYTES, RECEIPT_IMAGE_MAX_DIM, myProfile } from '../../state.js';
import { $, todayISO, setButtonText } from '../../utils/format.js';
import { escapeHtml, safeDataUrl } from '../../utils/amount-input.js';
import { accountsToCsv, budgetsToCsv, categoriesToCsv, entriesToCsv, recurringToCsv } from '../../backup/csv.js';
import { downloadWorkbook } from '../../backup/excel.js';
import { buildFullBackup, downloadTextFile } from '../../backup/full-backup.js';
import { toast } from '../../components/toast.js';
import { renderAvatar, renderJobTitleHistory, saveProfile, upsertJobTitleHistory } from '../profile/profile-data.js';
import { closeModal, openModal } from '../../components/dialogs.js';

// ---------- receipt attachments (add/edit entry form) ----------
// Images are downscaled + re-encoded as JPEG (same idea as the avatar
// above) so a phone photo doesn't blow past the per-key size limits of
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
export function openReceiptViewer(receipt){
  $('receipt-view-name').textContent = receipt.name || 'Receipt';
  const isPdf = (receipt.type || '').includes('pdf') || /\.pdf$/i.test(receipt.name || '');
  const body = $('receipt-view-body');
  const src = safeDataUrl(receipt.dataUrl);
  // sandbox (no allow-scripts/allow-same-origin) is defense-in-depth: the
  // "PDF" label comes from the file's name/type at upload time, which a
  // renamed file can spoof, so this stops a disguised HTML file from ever
  // running script even if a browser's PDF viewer treats it as markup.
  body.innerHTML = isPdf
    ? `<iframe src="${escapeHtml(src)}" title="Receipt PDF" sandbox=""></iframe>`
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

  $('btn-username-save').addEventListener('click', async ()=>{
    const name = $('profile-username').value.trim();
    myProfile.username = name;
    renderAvatar();
    await saveProfile('Username saved');
  });
  $('btn-jobtitle-save').addEventListener('click', async ()=>{
    const title = $('profile-jobtitle').value.trim();
    const dateVal = $('profile-jobtitle-date').value || todayISO();
    upsertJobTitleHistory(dateVal, title);
    renderJobTitleHistory();
    await saveProfile('Job title saved');
  });
  if($('btn-export-my-csv')){
    $('btn-export-my-csv').addEventListener('click', ()=>{
      if(!state.entries.length){ toast('No entries to export yet', true); return; }
      const stamp = todayISO();
      downloadTextFile(`transactions-${stamp}.csv`, entriesToCsv(state.entries));
      toast('CSV downloaded');
    });
  }
  if($('btn-export-categories-csv')){
    $('btn-export-categories-csv').addEventListener('click', ()=>{
      if(!state.EXPENSE_CATS.length && !state.INCOME_CATS.length){ toast('No categories to export yet', true); return; }
      downloadTextFile(`categories-${todayISO()}.csv`, categoriesToCsv());
      toast('CSV downloaded');
    });
  }
  if($('btn-export-accounts-csv')){
    $('btn-export-accounts-csv').addEventListener('click', ()=>{
      if(!state.accounts.length){ toast('No accounts to export yet', true); return; }
      downloadTextFile(`accounts-${todayISO()}.csv`, accountsToCsv());
      toast('CSV downloaded');
    });
  }
  if($('btn-export-budgets-csv')){
    $('btn-export-budgets-csv').addEventListener('click', ()=>{
      if(!state.budgets.categories.length && !state.budgets.overallUSD && !state.budgets.overallLBP){ toast('No budgets to export yet', true); return; }
      downloadTextFile(`budgets-${todayISO()}.csv`, budgetsToCsv());
      toast('CSV downloaded');
    });
  }
  if($('btn-export-recurring-csv')){
    $('btn-export-recurring-csv').addEventListener('click', ()=>{
      if(!state.recurring.length){ toast('No recurring rules to export yet', true); return; }
      downloadTextFile(`recurring-${todayISO()}.csv`, recurringToCsv());
      toast('CSV downloaded');
    });
  }
  if($('btn-export-excel')){
    $('btn-export-excel').addEventListener('click', async ()=>{
      try{
        await downloadWorkbook(`tda-accounting-backup-${todayISO()}.xlsx`);
        toast('Excel file downloaded');
      }catch(e){
        toast('Could not build the Excel file — try the CSV exports instead', true);
      }
    });
  }
  if($('btn-export-full-backup')){
    $('btn-export-full-backup').addEventListener('click', ()=>{
      downloadTextFile(`tda-accounting-full-backup-${todayISO()}.json`, JSON.stringify(buildFullBackup(), null, 2), 'application/json;charset=utf-8;');
      toast('Backup downloaded');
    });
  }
}
