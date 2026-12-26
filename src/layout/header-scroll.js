import { $ } from '../utils/format.js';
import { closeNavMenu } from './navigation.js';

export function setupHeaderScroll() {
  // ---------- shrinking header on scroll ----------
  // Compacts the sticky header once the page scrolls past a small
  // threshold, and restores it once scrolled back near the top.
  //
  // Root cause of the lag + the shrink/unshrink loop: resizing the
  // header (the shrink class, or the nav row collapsing) removes real
  // height from the page. On a page that isn't much taller than the
  // viewport, that height change can shift the browser's max scroll
  // position, so the browser clamps/nudges scrollY on its own right
  // after we resize. That nudge fires another scroll event that looks
  // like a real user scroll — reading as "back at the top" or "back
  // past the threshold" — which flips the state right back, resizing
  // the header again, and so on. `overflow-anchor:none` on
  // .site-header-sticky (see CSS) removes one source of that; a
  // previous fix here tried to cover the rest with a fixed-time
  // cooldown after every flip, but that also blocked *genuine* scroll
  // input for the same window, which is what read as lag — and on
  // short/awkward-height pages the self-caused jump could still land
  // outside that fixed window, letting the loop through anyway.
  //
  // Fix: use a ResizeObserver on the header itself, which only fires
  // when the header's rendered size actually changes. When it does, we
  // skip the next few scroll-driven decisions — just long enough for
  // any self-caused scroll adjustment to finish — instead of guessing a
  // duration. Every scroll event that isn't a side-effect of our own
  // resize is handled immediately, on the next frame, with no delay.
  //
  // On desktop/wide screens, scrolling down also collapses the tab row
  // entirely (nav-collapsed) to reclaim vertical space, leaving a small
  // chevron tab to bring it back. That same tab flips to point up once
  // the nav is open (while still scrolled down) so it can be collapsed
  // again without leaving the page. Scrolling back to the top always
  // resets everything to normal, tab included.
  (function(){
    const headerWrap = document.querySelector('.site-header-sticky');
    const navRevealBtn = $('btn-nav-reveal');
    if(!headerWrap) return;
    let navManuallyOpened = false;
    function updateRevealBtn(){
      if(!navRevealBtn) return;
      const collapsed = headerWrap.classList.contains('nav-collapsed');
      navRevealBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      navRevealBtn.setAttribute('aria-label', collapsed ? 'Show navigation' : 'Hide navigation');
    }
    // Keyboard users tabbing through the nav shouldn't have it collapse
    // out from under them mid-navigation — while focus is inside it,
    // treat it the same as a manual open and leave it alone.
    const navTabsEl = $('nav-tabs');
    if(navTabsEl){
      navTabsEl.addEventListener('focusin', ()=>{
        if(window.innerWidth > 900){
          headerWrap.classList.remove('nav-collapsed');
          navManuallyOpened = true;
          updateRevealBtn();
        }
      });
    }
    let navHovered = false;
    if(navTabsEl){
      navTabsEl.addEventListener('mouseenter', ()=>{ navHovered = true; });
      navTabsEl.addEventListener('mouseleave', ()=>{ navHovered = false; });
    }
    // Number of upcoming scroll-driven checks to skip after the header's
    // own size changes (set by the ResizeObserver below, consumed one
    // per animation frame in applyShrink). This — not a timer — is what
    // stops the loop.
    let suppressChecks = 0;
    function applyShrink(){
      const rawY = window.scrollY || document.documentElement.scrollTop || 0;
      // Being essentially at the very top of the page is unambiguous —
      // no self-caused resize/clamp jump ever needs "settling" here, so
      // this check runs before (and overrides) the suppression window
      // below. This is the guaranteed fix for the header/menu getting
      // stuck shrunk: no matter what state a pending resize-suppression
      // left things in, the moment we're back at the top we force full
      // size immediately, every time.
      if(rawY <= 2){
        suppressChecks = 0;
        // Deliberately ignores navHovered too — resting the mouse over
        // the nav shouldn't be able to keep it collapsed once the page
        // is genuinely back at the top.
        headerWrap.classList.remove('shrink', 'nav-collapsed', 'nav-scrolled');
        navManuallyOpened = false;
        updateRevealBtn();
        return;
      }
      if(suppressChecks > 0){
        suppressChecks--;
        return;
      }
      // Clamp negative values from iOS/Android rubber-band overscroll so
      // a bounce at the top never misreads as "scrolled past the top".
      const y = Math.max(0, rawY);
      const hoveringNav = navHovered && window.innerWidth > 900;

      const isShrunk = headerWrap.classList.contains('shrink');
      if(y > 64 && !isShrunk){
        headerWrap.classList.add('shrink');
      } else if(y < 24 && isShrunk){
        headerWrap.classList.remove('shrink');
      }

      if(window.innerWidth > 900){
        // Hovering the nav only pauses it from auto-collapsing out from
        // under the cursor — the header itself still shrinks and
        // expands normally while that happens.
        if(!hoveringNav){
          const isCollapsed = headerWrap.classList.contains('nav-collapsed');
          if(y > 80){
            headerWrap.classList.add('nav-scrolled');
            if(!navManuallyOpened && !isCollapsed){
              headerWrap.classList.add('nav-collapsed');
            }
          } else if(y < 24 && (isCollapsed || headerWrap.classList.contains('nav-scrolled'))){
            headerWrap.classList.remove('nav-scrolled', 'nav-collapsed');
            navManuallyOpened = false;
          }
          updateRevealBtn();
        }
      } else {
        headerWrap.classList.remove('nav-collapsed', 'nav-scrolled');
        navManuallyOpened = false;
      }
    }
    // Whenever the header's rendered size actually changes — the shrink
    // class, the nav row collapsing, or a text/orientation reflow — give
    // any resulting scroll-position adjustment a few frames to settle
    // before trusting scrollY again. Ties the fix to the real cause
    // instead of a guessed duration, on any screen size.
    let firstResize = true;
    const ro = new ResizeObserver(()=>{
      if(firstResize){ firstResize = false; return; } // ignore the initial layout measurement
      suppressChecks = 3;
    });
    ro.observe(headerWrap);
    // Standard requestAnimationFrame scroll throttle: at most one check
    // per rendered frame, always on the next frame rather than after an
    // artificial delay, so the shrink tracks the scroll smoothly with no
    // added lag.
    let ticking = false;
    window.addEventListener('scroll', ()=>{
      if(!ticking){
        window.requestAnimationFrame(()=>{
          applyShrink();
          ticking = false;
        });
        ticking = true;
      }
    }, {passive:true});
    if(navRevealBtn){
      navRevealBtn.addEventListener('click', ()=>{
        const collapsed = headerWrap.classList.contains('nav-collapsed');
        if(collapsed){
          headerWrap.classList.remove('nav-collapsed');
          navManuallyOpened = true;
        } else {
          headerWrap.classList.add('nav-collapsed');
          navManuallyOpened = false;
        }
        updateRevealBtn();
      });
    }
    applyShrink();
  })();
  window.addEventListener('resize', ()=>{
    if(window.innerWidth > 900) closeNavMenu();
    else document.querySelector('.site-header-sticky')?.classList.remove('nav-collapsed', 'nav-scrolled');
  });
}
