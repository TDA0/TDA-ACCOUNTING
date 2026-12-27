// The address keeps the page that is open (…/#budgets), so Back and Forward move between
// pages and a refresh stays where it was.

const names = () => [...document.querySelectorAll('#nav-tabs .tab-btn:not([hidden])')].map(btn => btn.dataset.tab);
const pageIn = (hash) => names().find(name => '#' + name === hash) || null;

let current = null;

/* The page named in the address, or New entry. */
export function startPage(){
  current = pageIn(location.hash) || 'add';
  history.scrollRestoration = 'manual';
  // Sign-in links carry their own part after the #, so the address itself is left alone.
  history.replaceState({ page: current }, '');
  return current;
}

export function rememberPage(page){
  if(page === current) return;
  history.replaceState({ page: current, scroll: window.scrollY }, '');
  history.pushState({ page }, '', '#' + page);
  current = page;
}

/* show(page, scroll) opens a page. closeTop() closes a dialog or menu, if one is open. */
export function setupPageHistory(show, closeTop){
  window.addEventListener('popstate', (ev)=>{
    const page = ev.state?.page || pageIn(location.hash);
    if(!page || current === null) return; // a sign-in link being cleaned up
    if(closeTop()){
      // Back closed what was on top, so the page stays.
      history.pushState({ page: current }, '', '#' + current);
      return;
    }
    if(page === current || !names().includes(page)) return;
    current = page;
    show(page, ev.state?.scroll || 0);
  });
}
