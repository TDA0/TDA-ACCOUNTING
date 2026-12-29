// Asks for the PIN that is set: on the lock screen, and in the window that changes it.
import { clockOf, createPinPad } from '../../components/pin-pad.js';
import { checkPin, savedPin, waitLeft } from '../../services/pin.js';

/* error and wait are the elements that say what went wrong and count down. onRight runs once the PIN was right. */
export function createPinQuestion({ box, error, wait, onRight }){
  let counting = null, asking = 0;
  const say = (words) => { error.textContent = words; error.hidden = !words; };
  const stop = () => { clearInterval(counting); counting = null; wait.hidden = true; };

  function countDown(){
    const left = waitLeft();
    wait.hidden = !left;
    wait.textContent = left ? `Try again in ${clockOf(left)}` : '';
    if(left){ counting ??= setInterval(countDown, 1000); return; }
    if(!counting) return;
    stop();
    say('');
    pad.reset();
    pad.setOff(false);
  }
  const pad = createPinPad(box, async (digits) => {
    const turn = asking;
    pad.setOff(true);
    say('');
    let answer;
    try{ answer = await checkPin(digits); }
    catch{ answer = null; }
    if(turn !== asking) return; // closed meanwhile
    if(answer?.right){
      await pad.right();
      if(turn !== asking) return;
      stop();
      onRight();
      return;
    }
    pad.wrong();
    if(waitLeft()){ say('Too many wrong tries.'); countDown(); return; }
    pad.setOff(false);
    say(answer ? `That PIN is not right. Tries left: ${answer.left}` : 'Something went wrong. Try again.');
  });
  return {
    pad,
    start(){
      asking++;
      stop();
      say('');
      pad.reset(savedPin()?.length);
      pad.setOff(false);
      if(waitLeft()){ pad.setOff(true); say('Too many wrong tries.'); countDown(); }
    },
    end(){ asking++; stop(); pad.reset(); },
  };
}
