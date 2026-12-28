// The profile photos of the accounts on the Admin page. They are asked for apart from the
// list, and only for the accounts on the screen; until one is there, the circle shows a letter.
import { play } from '../../components/motion.js';
import { myProfile, state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { adminCall } from './admin-api.js';

const AT_ONCE = 25; // the server answers at most 50
const photos = new Map(); // account id -> photo
const asked = new Set();
let waiting = [];

// Only a picture that is stored as text: never an address, which would call another site.
const isPhoto = (photo) => typeof photo === 'string' && /^data:image\//i.test(photo);
const photoOf = (id) => (id === state.currentUser?.id ? (isPhoto(myProfile.avatar) ? myProfile.avatar : '') : photos.get(id) || '');

export function photoHtml(id){
  const photo = photoOf(id);
  return photo ? `<img src="${escapeHtml(photo)}" alt="">` : '';
}

/* Puts the photo in the circles of this account that are on the screen, without drawing anything else. */
export function setPhoto(id, photo){
  if(isPhoto(photo)) photos.set(id, photo); else photos.delete(id);
  const now = photoOf(id);
  document.querySelectorAll('.au-avatar').forEach(circle => {
    const shown = circle.querySelector('img');
    if(circle.dataset.user !== id || (shown?.getAttribute('src') || '') === now) return;
    shown?.remove();
    if(!now) return;
    circle.insertAdjacentHTML('afterbegin', photoHtml(id));
    if(!shown) play(circle.firstElementChild, [{ opacity: 0, scale: 0.7 }, {}]);
  });
}

async function askForWaiting(){
  const ids = waiting;
  waiting = [];
  for(let at = 0; at < ids.length; at += AT_ONCE){
    const some = ids.slice(at, at + AT_ONCE);
    try{
      const found = (await adminCall('user_photos', { userIds: some })).photos || {};
      some.forEach(id => setPhoto(id, found[id]));
    } catch(e){ return; } // the letters stay; the next refresh asks again
  }
}

/* Asks once for each account; calls made together become one request. */
export function loadPhotos(ids){
  const fresh = ids.filter(id => !asked.has(id) && id !== state.currentUser?.id);
  if(!fresh.length) return;
  if(!waiting.length) setTimeout(askForWaiting);
  fresh.forEach(id => { asked.add(id); waiting.push(id); });
}

/* After a refresh the photos are asked for again; the ones shown stay until then. */
export const askPhotosAgain = () => asked.clear();
