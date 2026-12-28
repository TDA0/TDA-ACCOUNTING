// The canvas a picture is drawn on before it is saved as a JPEG. A JPEG has no
// see-through parts and would show them black, so the canvas starts white.
export function photoCanvas(width, height){
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}
