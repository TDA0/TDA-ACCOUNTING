// Profile photo, also shown in the menu.
import { play } from '../../components/motion.js';
import { toast } from '../../components/toast.js';
import { icon } from '../../icons/icons.js';
import { saveProfile } from './profile-data.js';
import { myProfile, state } from '../../state.js';
import { escapeHtml, safeDataUrl } from '../../utils/amount-input.js';
import { $ } from '../../utils/format.js';
import { photoCanvas } from '../../utils/photo-canvas.js';

export function renderAvatar(){
  const circle = $('avatar-circle');
  $('btn-avatar-remove').hidden = !safeDataUrl(myProfile.avatar);
  if(safeDataUrl(myProfile.avatar)){
    circle.innerHTML = `<img src="${escapeHtml(safeDataUrl(myProfile.avatar))}" alt="Profile photo">`;
  } else {
    const initial = (myProfile.username || (state.currentUser && state.currentUser.email) || '?').trim().charAt(0).toUpperCase();
    circle.innerHTML = '';
    circle.textContent = initial || '?';
  }
  updateNavProfileSlot();
}

/* The photo was changed: it grows into its ring. */
function showNewPhoto(){
  renderAvatar();
  play($('avatar-circle'), [{ scale:0.7, opacity:0.2 }, { scale:1.05, opacity:1, offset:0.6 }, { scale:1 }], { duration:560 });
}

function updateNavProfileSlot(){
  const slot = $('nav-profile-slot');
  if(!slot) return;
  const label = escapeHtml(myProfile.username) || 'Profile';
  slot.innerHTML = safeDataUrl(myProfile.avatar)
    ? `<img src="${escapeHtml(safeDataUrl(myProfile.avatar))}" alt=""><span class="tab-lbl"${myProfile.username ? ' translate="no"' : ''}>${label}</span>`
    : `${icon('profile')}<span class="tab-lbl"${myProfile.username ? ' translate="no"' : ''}>${label}</span>`;
}

export function setupProfilePhoto() {
  $('avatar-input').addEventListener('change', (ev)=>{
    const file = ev.target.files && ev.target.files[0];
    if(!file) return;
    // Accept any image type (PNG, JPG/JPEG, GIF, WEBP, HEIC, BMP, SVG, etc.),
    // whether picked from the device's photo gallery or a general file browser.
    // Some pickers (esp. "Files" on mobile) leave file.type blank, so fall back
    // to checking the extension when the MIME type isn't reported.
    const isImageType = file.type.startsWith('image/');
    const isImageExt = /\.(png|jpe?g|gif|webp|bmp|heic|heif|avif|svg|tiff?)$/i.test(file.name || '');
    if(!isImageType && !isImageExt){ toast('Choose an image file', true); return; }
    const img = new Image();
    const reader = new FileReader();
    reader.onload = (e)=>{
      img.onload = async ()=>{
        const size = 240;
        const { canvas, ctx } = photoCanvas(size, size);
        const scale = Math.max(size/img.width, size/img.height);
        const w = img.width*scale, h = img.height*scale;
        ctx.drawImage(img, (size-w)/2, (size-h)/2, w, h);
        myProfile.avatar = canvas.toDataURL('image/jpeg', 0.85);
        showNewPhoto();
        await saveProfile('Profile photo updated');
      };
      img.onerror = ()=>{
        toast('Could not read that image — try a different file', true);
      };
      img.src = e.target.result;
    };
    reader.onerror = ()=>{
      toast('Could not read that image — try a different file', true);
    };
    reader.readAsDataURL(file);
    ev.target.value = '';
  });
  $('btn-avatar-remove').addEventListener('click', async ()=>{
    if(!myProfile.avatar) return;
    myProfile.avatar = '';
    showNewPhoto();
    await saveProfile('Profile photo removed');
  });
}
