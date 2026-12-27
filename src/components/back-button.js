// Lets the phone's Back button close what is open on top of the page instead of leaving the page.

/* Calls close when the person presses Back. Returns a function that stops listening.
   Browsers without CloseWatcher are covered in layout/page-history.js. */
export function closeOnBack(close) {
  if (!('CloseWatcher' in window)) return () => {};
  const watcher = new CloseWatcher();
  watcher.onclose = close;
  return () => {
    watcher.onclose = null;
    watcher.destroy();
  };
}
