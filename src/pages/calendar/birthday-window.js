// The window that adds or edits a birthday.
import { askConfirm } from '../../components/confirm.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { toast } from '../../components/toast.js';
import { MY_BIRTHDAY, isMine, isRealBirthday, saveBirthdays } from '../../domain/birthdays.js';
import { addRecord, editedIndex, forgetUnsaved, isRunning, onPress } from '../../services/add-record.js';
import { BIRTHDAYS_KEY, MONTH_NAMES, state } from '../../state.js';
import { $, todayISO } from '../../utils/format.js';
import { birthdaysChanged } from './birthdays.js';

let editingId = null; // null for a new one
let mine = false;
let who = 'family';

function chooseWho(value){
  who = value;
  document.querySelectorAll('#birthday-who button').forEach(button => {
    button.classList.toggle('on', button.dataset.who === value);
    button.setAttribute('aria-pressed', button.dataset.who === value);
  });
}
const showLeapHint = () => { $('birthday-leap-hint').hidden = !($('birthday-day').value === '29' && $('birthday-month').value === '2'); };

/* id: edit this one. mine: the user's own. date: start from this day of the calendar. */
export function openBirthdayWindow({ id = null, mine: own = false, date = null } = {}){
  if(isRunning('birthday-save')) return;
  const b = state.birthdays.find(x => x.id === id);
  editingId = b ? id : null;
  mine = b ? isMine(b) : own;
  forgetUnsaved('birthday');
  $('birthday-window-title').textContent = mine ? 'Your birthday' : b ? 'Edit birthday' : 'Add a birthday';
  $('birthday-person').hidden = mine;
  $('birthday-name').value = b && !mine ? b.name : '';
  chooseWho(b?.who === 'friend' ? 'friend' : 'family');
  $('birthday-day').value = b ? b.day : date ? Number(date.slice(8)) : '';
  $('birthday-month').value = b ? b.month : date ? Number(date.slice(5, 7)) : '';
  $('birthday-year').value = b?.year || '';
  $('birthday-delete').hidden = !b;
  showLeapHint();
  openModal('modal-birthday');
}

/* What was entered, or null after saying what is wrong. */
function readForm(){
  const wrong = (text, field) => { toast(text, true); $(field).focus(); return null; };
  const name = $('birthday-name').value.trim();
  if(!mine && !name) return wrong('Enter a name', 'birthday-name');
  const day = Number($('birthday-day').value), month = Number($('birthday-month').value);
  if(!day) return wrong('Choose the day', 'birthday-day');
  if(!month) return wrong('Choose the month', 'birthday-month');
  const typed = $('birthday-year').value.trim(), thisYear = Number(todayISO().slice(0, 4));
  const year = typed ? Number(typed) : null;
  if(typed && !(Number.isInteger(year) && year >= 1900 && year <= thisYear)) return wrong('Enter the full birth year, or leave it empty', 'birthday-year');
  if(!isRealBirthday({ day, month, year })) return wrong('This date does not exist', 'birthday-day');
  if(year === thisYear && `${typed}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` > todayISO()) return wrong('A birth date cannot be in the future', 'birthday-year');
  return mine ? { day, month, year } : { name, who, day, month, year };
}
async function save(){
  const fields = readForm();
  if(!fields) return;
  const b = state.birthdays[editedIndex(state.birthdays, mine ? MY_BIRTHDAY : editingId)];
  let ok;
  if(b){
    Object.assign(b, fields);
    ok = await saveBirthdays('Birthday saved');
  } else {
    const record = { ...(mine && { id: MY_BIRTHDAY }), ...fields, enabled: true };
    ok = await addRecord(mine ? 'my birthday' : 'birthday', BIRTHDAYS_KEY, v => v, record, ()=> saveBirthdays('Birthday added'));
  }
  birthdaysChanged();
  if(ok) closeModal('modal-birthday');
}
async function remove(){
  if(isRunning('birthday-save')) return;
  if(!(await askConfirm('Delete this birthday?', 'It will no longer appear on the calendar in any year.', 'Delete'))) return;
  state.birthdays = state.birthdays.filter(b => b.id !== editingId);
  const ok = await saveBirthdays('Birthday deleted');
  birthdaysChanged();
  if(ok) closeModal('modal-birthday');
}

export function setupBirthdayWindow() {
  $('birthday-day').insertAdjacentHTML('beforeend', Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join(''));
  $('birthday-month').insertAdjacentHTML('beforeend', MONTH_NAMES.map((name, i) => `<option value="${i + 1}">${name}</option>`).join(''));
  $('birthday-day').addEventListener('change', showLeapHint);
  $('birthday-month').addEventListener('change', showLeapHint);
  $('birthday-who').addEventListener('click', (ev)=>{
    const button = ev.target.closest('button');
    if(button) chooseWho(button.dataset.who);
  });
  onPress('birthday-save', save);
  onPress('birthday-delete', remove);
  $('modal-birthday-close').addEventListener('click', ()=> closeModal('modal-birthday'));
}
