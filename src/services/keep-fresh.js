// Rechecks something from outside by itself while the page is open, so nobody
// has to press a button. A hidden page rests and catches up when it is looked at
// again, and a failed check is tried again after a minute, then less and less often.
const TICK_MS = 60 * 1000;

/* check() answers false when it did not get what it wanted. */
export function keepFresh(check, everyMs){
  let last = null, failures = 0, busy = false;
  const wait = () => failures ? Math.min(everyMs, TICK_MS * 2 ** (failures - 1)) : everyMs;
  const run = async ()=>{
    if(busy) return;
    busy = true;
    try{ failures = (await check()) === false ? failures + 1 : 0; }
    catch{ failures++; }
    last = Date.now();
    busy = false;
  };
  const runIfDue = ()=>{
    // abs: a clock that was set back must not stop the checks.
    if(!document.hidden && (last === null || Math.abs(Date.now() - last) >= wait())) run();
  };
  run();
  setInterval(runIfDue, TICK_MS);
  document.addEventListener('visibilitychange', runIfDue);
  window.addEventListener('online', ()=>{ if(failures) run(); });
}
