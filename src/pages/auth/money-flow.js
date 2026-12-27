import { $ } from '../../utils/format.js';

/* The picture beside the sign-in form: a stream of coins that splits toward
   everyday spending. It is decoration, so it shows no amounts and is hidden from
   screen readers. The places it leads to are plain HTML, laid out in
   account.css; this file only draws the streams between the edge and them.

   Positions are worked out along the stream (0 to 1) and across it, then
   turned into x and y. On computers the stream comes in from the side, on
   phones and tablets from the top. */

const SHARES = [0.3, 0.24, 0.18, 0.15, 0.13]; // how wide each stream is, in page order
const COIN_SPEED = 95; // px a second
const OPENING = 1600; // ms for the streams to reach the end
const STRAIGHT = 0.14; // the part before the streams separate
const STEPS = 28;
const STILL_AT = 60000; // the moment shown when the device asks for less motion

const ease = (t) => t * t * t * (t * (6 * t - 15) + 10);
const fraction = (n) => n - Math.floor(n);

export function setupMoneyFlow(){
  const panel = $('auth-brand');
  const canvas = $('money-flow');
  const places = [...$('money-places').children];
  const ctx = canvas.getContext('2d');
  const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let shape = null;
  let openedAt = 0;
  let frame = 0;

  function measure(){
    const box = panel.getBoundingClientRect();
    if(!box.width) return null; // signed in: the screen is hidden
    const tiles = places.map(place => place.firstElementChild).filter(tile => tile.getClientRects().length);
    const style = getComputedStyle(panel);
    const fromTop = style.getPropertyValue('--flow-from').trim() === 'top';
    const mirrored = !fromTop && style.direction === 'rtl';
    const ends = tiles.map(tile => {
      const r = tile.getBoundingClientRect();
      if(fromTop) return { along: r.top - box.top, across: r.left + r.width / 2 - box.left };
      return { along: mirrored ? box.right - r.right : r.left - box.left, across: r.top + r.height / 2 - box.top };
    });
    const across = ends.map(end => end.across);
    const spread = Math.max(...across) - Math.min(...across);
    // In a row under a stream from the top, a mirrored page runs right to left.
    const order = ends.map((_, i) => i).sort((a, b) => across[a] - across[b]);
    const scale = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(box.width * scale);
    canvas.height = Math.round(box.height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    return {
      width: box.width, height: box.height, tiles, ends, order, fromTop, mirrored,
      middle: (Math.max(...across) + Math.min(...across)) / 2,
      thickness: Math.min(spread * 0.5, 170),
      coin: fromTop ? 4 : 8,
      gap: fromTop ? 48 : 110, // between coins; wider on the narrower streams
      tile: tiles[0].offsetWidth,
      green: style.getPropertyValue('--chart-in').trim(),
      gold: style.getPropertyValue('--accent').trim(),
      edge: style.getPropertyValue('--deep').trim(),
      lang: document.documentElement.lang,
      laps: tiles.map(() => []),
    };
  }
  const place = (along, across) =>
    shape.fromTop ? [across, along] : [shape.mirrored ? shape.width - along : along, across];

  // The shares drift slowly, the way one month differs from the next.
  function streams(now){
    const shares = shape.tiles.map((_, i) => SHARES[i] * (1 + 0.32 * Math.sin(now / 2600 + i * 2.4)));
    const total = shares.reduce((sum, share) => sum + share, 0);
    const list = [];
    let from = shape.middle - shape.thickness / 2;
    for(const i of shape.order){
      const width = shares[i] / total * shape.thickness;
      list[i] = { start: from + width / 2, end: shape.ends[i].across, length: shape.ends[i].along, width };
      from += width;
    }
    return list;
  }
  const bend = (t) => ease(Math.max(0, (t - STRAIGHT) / (1 - STRAIGHT)));
  const centre = (stream, t) => stream.start + (stream.end - stream.start) * bend(t);
  // Never wider than the place it leads to by the time it gets there.
  const widthAt = (stream, t) => stream.width + (Math.min(stream.width, shape.tile * 0.8) - stream.width) * bend(t);

  function drawStream(stream, opened){
    const { length } = stream;
    const half = (t) => widthAt(stream, t) / 2 - 0.75; // a hairline between neighbours
    ctx.beginPath();
    for(let n = 0; n <= STEPS; n++){
      const t = n / STEPS * opened;
      ctx.lineTo(...place(t * length, centre(stream, t) - half(t)));
    }
    for(let n = STEPS; n >= 0; n--){
      const t = n / STEPS * opened;
      ctx.lineTo(...place(t * length, centre(stream, t) + half(t)));
    }
    const fill = ctx.createLinearGradient(...place(0, 0), ...place(length, 0));
    fill.addColorStop(0, shape.green + 'e6');
    fill.addColorStop(0.45, shape.green + '99');
    fill.addColorStop(1, shape.green + '4d');
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function drawCoins(stream, i, elapsed, opened){
    const count = Math.max(2, Math.round(stream.length / shape.gap / (1 + i * 0.16)));
    for(let n = 0; n < count; n++){
      const travelled = elapsed * COIN_SPEED / 1000 / stream.length + n / count + i * 0.37;
      const t = fraction(travelled);
      const lap = Math.floor(travelled);
      if(shape.laps[i][n] !== undefined && shape.laps[i][n] !== lap && opened === 1) arrive(shape.tiles[i]);
      shape.laps[i][n] = lap;
      if(t > opened) continue;
      const lane = (fraction(n * 0.618 + i * 0.29) - 0.5) * Math.max(0, widthAt(stream, t) - shape.coin * 2.4);
      const [x, y] = place(t * stream.length, centre(stream, t) + lane);
      const turn = Math.abs(Math.cos(elapsed / 620 + n * 1.9 + i));
      const wide = shape.coin * (0.25 + 0.75 * turn);
      ctx.beginPath();
      ctx.ellipse(x, y, wide, shape.coin, 0, 0, Math.PI * 2);
      ctx.fillStyle = shape.gold;
      ctx.fill();
      if(turn < 0.35) continue; // seen from the side: no face to draw
      ctx.beginPath();
      ctx.ellipse(x, y, wide * 0.62, shape.coin * 0.62, 0, 0, Math.PI * 2);
      ctx.lineWidth = shape.coin / 6;
      ctx.strokeStyle = shape.edge + '80';
      ctx.stroke();
    }
  }
  function arrive(tile){
    if(tile.getAnimations().length) return;
    tile.animate([{}, { boxShadow: '0 0 0 2px var(--accent)', scale: 1.08, offset: 0.25 }, {}], { duration: 800, easing: 'ease-out' });
  }

  function draw(now, elapsed){
    const opened = 1 - (1 - Math.min(1, elapsed / OPENING)) ** 3;
    ctx.clearRect(0, 0, shape.width, shape.height);
    const list = streams(now);
    list.forEach(stream => drawStream(stream, opened));
    list.forEach((stream, i) => drawCoins(stream, i, elapsed, opened));
  }
  function tick(now){
    if(shape.lang !== document.documentElement.lang) shape = measure();
    if(!shape){ frame = 0; return; }
    draw(now, now - openedAt);
    frame = requestAnimationFrame(tick);
  }
  function restart(){
    cancelAnimationFrame(frame);
    frame = 0;
    const wasHidden = !shape;
    shape = measure();
    if(!shape) return;
    if(lessMotion.matches){ draw(STILL_AT, STILL_AT); return; }
    if(wasHidden) openedAt = performance.now();
    draw(performance.now(), performance.now() - openedAt); // resizing clears the canvas
    frame = requestAnimationFrame(tick);
  }

  // Also runs when the screen is hidden after signing in, and shown again.
  const watcher = new ResizeObserver(restart);
  watcher.observe(panel);
  watcher.observe($('money-places'));
  lessMotion.addEventListener('change', restart);
}
