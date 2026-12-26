import { state } from '../../state.js';
import { myProfile } from '../../state.js';
import { $ } from '../../utils/format.js';
import { toast } from '../../components/toast.js';
import { saveProfile } from '../profile/profile-data.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { renderProfile } from '../profile/profile.js';

// ---------- onboarding (required for every new profile) ----------
// Shown once, right after init(), whenever no profile record has ever
// been saved for this account (see hasSavedProfile in loadProfile) —
// covers a brand-new signup, a freshly-confirmed email logging in for
// the first time, and a first-time "Skip" into local-only mode alike,
// since all three land here with nothing saved yet. Deliberately has no
// close button and is excluded from the generic backdrop-click-to-close
// handler above, so it can't be dismissed without completing it.
let onboardingAvatarDataUrl = '';
function updateOnboardingContinueState(){
  const name = $('onboarding-username').value.trim();
  $('onboarding-continue').disabled = !(name && onboardingAvatarDataUrl);
}
export function showOnboardingModal(){
  onboardingAvatarDataUrl = '';
  $('onboarding-username').value = '';
  $('onboarding-avatar-circle').innerHTML = '?';
  $('onboarding-error').textContent = '';
  updateOnboardingContinueState();
  openModal('modal-onboarding');
}

export function setupOnboarding() {
  $('onboarding-avatar-input').addEventListener('change', (ev)=>{
    const file = ev.target.files && ev.target.files[0];
    if(!file) return;
    const isImageType = file.type.startsWith('image/');
    const isImageExt = /\.(png|jpe?g|gif|webp|bmp|heic|heif|avif|svg|tiff?)$/i.test(file.name || '');
    if(!isImageType && !isImageExt){ $('onboarding-error').textContent = 'Choose an image file.'; return; }
    const img = new Image();
    const reader = new FileReader();
    reader.onload = (e)=>{
      img.onload = ()=>{
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        const scale = Math.max(size/img.width, size/img.height);
        const w = img.width*scale, h = img.height*scale;
        ctx.drawImage(img, (size-w)/2, (size-h)/2, w, h);
        onboardingAvatarDataUrl = canvas.toDataURL('image/jpeg', 0.85);
        $('onboarding-avatar-circle').innerHTML = `<img src="${onboardingAvatarDataUrl}" alt="Profile photo">`;
        $('onboarding-error').textContent = '';
        updateOnboardingContinueState();
      };
      img.onerror = ()=>{
        $('onboarding-error').textContent = 'Could not read that image — try a different file.';
      };
      img.src = e.target.result;
    };
    reader.onerror = ()=>{
      $('onboarding-error').textContent = 'Could not read that image — try a different file.';
    };
    reader.readAsDataURL(file);
    ev.target.value = '';
  });
  $('onboarding-username').addEventListener('input', updateOnboardingContinueState);
  $('onboarding-username').addEventListener('keydown', (ev)=>{
    if(ev.key === 'Enter' && !$('onboarding-continue').disabled) $('onboarding-continue').click();
  });
  $('onboarding-continue').addEventListener('click', async ()=>{
    const name = $('onboarding-username').value.trim();
    if(!name){ $('onboarding-error').textContent = 'Pick a username to continue.'; return; }
    if(!onboardingAvatarDataUrl){ $('onboarding-error').textContent = 'Add a profile photo to continue.'; return; }
    const btn = $('onboarding-continue');
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Saving…';
    myProfile.username = name;
    myProfile.avatar = onboardingAvatarDataUrl;
    const ok = await saveProfile();
    if(ok){
      state.hasSavedProfile = true;
      closeModal('modal-onboarding');
      renderProfile();
      toast('Welcome! Your profile is set up.');
    } else {
      $('onboarding-error').textContent = "Couldn't save — check your connection and try again.";
      btn.disabled = false;
      btn.textContent = original;
    }
  });
}
