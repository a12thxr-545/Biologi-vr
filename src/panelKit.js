/** Shared layout for the in-world result screens: large type, few elements. */

export function panelBase(ctx, w, h, accent, title) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f7f9fb';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, w, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText(title, 32, 57, w - 64);
}

export function text(ctx, value, x, y, size = 30, color = '#132033', bold = false, maxWidth = 960) {
  ctx.fillStyle = color;
  ctx.font = `${bold ? 'bold ' : ''}${size}px sans-serif`;
  ctx.fillText(value, x, y, maxWidth);
}

export function card(ctx, x, y, w, h, fill = '#ffffff', stroke = '#dde3ea') {
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  ctx.fill();
  ctx.stroke();
}
