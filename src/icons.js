/**
 * One set of line icons for the page and for signs drawn on canvas, 24 × 24 units.
 * In a label they are written `:name:`, for example ':flame: เผาอาหาร'.
 *
 * Many outlines follow Lucide (lucide.dev), ISC License,
 * Copyright (c) Lucide Contributors: permission to use, copy, modify, and/or
 * distribute for any purpose with or without fee is granted, provided that this
 * notice appears in all copies. Provided "as is", without warranty.
 */
const dot = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;

const ICONS = {
  // Experiments
  microscope: ['M6 18h8', 'M3 22h18', 'M14 22a7 7 0 1 0 0-14h-1', 'M9 14h2', 'M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z', 'M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3'],
  flame: ['M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5Z'],
  heart: ['M12 20.5 4.2 12.8A5 5 0 0 1 11.3 5.7l.7.7.7-.7a5 5 0 0 1 7.1 7.1Z', 'M4 12h4l2-3 3 5.5 2-2.5h5'],
  dna: ['M7 2c0 7 10 6 10 13.5 0 3-1.5 4.500-3 6.500', 'M17 2c0 7-10 6-10 13.500 0 3 1.500 4.500 3 6.500', 'M7.800 5h8.400', 'M8.800 19h6.400', 'M7.500 14h9', 'M9.800 8h4.400'],
  lungs: ['M12 2.500v7.500', 'M12 10 8.700 12.500', 'M12 10l3.300 2.500', 'M8.700 7.500C5.500 7.500 2.500 13.500 2.500 18c0 3 2 3.500 4 2.500s2.700-2 2.700-4V8.300c0-.6-.1-.8-.5-.8Z', 'M15.300 7.500c3.200 0 6.200 6 6.200 10.500 0 3-2 3.500-4 2.500s-2.700-2-2.700-4V8.300c0-.6.1-.8.5-.8Z'],
  frog: ['M5 9.700C3.500 11 2.500 12.800 2.500 14.500 2.500 18 6.700 20.500 12 20.500s9.500-2.500 9.500-6c0-1.700-1-3.500-2.500-4.800', 'M9.800 8.300a11 11 0 0 1 4.400 0', dot(7.200, 7, 2.900), dot(16.800, 7, 2.900), 'M7 14.500c2.800 2.300 7.200 2.300 10 0', 'M7.200 7v.01', 'M16.800 7v.01'],
  flask: ['M10 2v6.300L4.600 18.800A2.200 2.200 0 0 0 6.500 22h11a2.200 2.200 0 0 0 1.900-3.200L14 8.300V2', 'M8.500 2h7', 'M7 15.500h10'],
  onion: ['M12 6.500c-1 2.500-8 3.500-8 9 0 3.500 3.500 5.500 8 5.500s8-2 8-5.500c0-5.500-7-6.500-8-9Z', 'M12 6.500V2', 'M12 6.500c-.500 3-3.500 5-3.500 9 0 2.500 1.500 5 3.500 5.500', 'M12 6.500c.500 3 3.500 5 3.500 9 0 2.500-1.500 5-3.500 5.500', 'M12 5 9 2.500', 'M12 5l3-2.500'],
  cell: ['M12 3c5 0 9.500 3 9.500 8.500S17.500 21 12 21 2.500 17.500 2.500 12 7 3 12 3Z', dot(12.500, 12, 3), 'M7 9v.01', 'M8 16.500v.01', 'M17.500 8.500v.01', 'M17 16.500v.01'],
  microbe: ['M5.200 18.800c-2.500-2.500-1-7 2.500-10.500s8-5 10.500-2.500 1.500 6.500-2 10-8.500 5.500-11 3Z', dot(11.500, 12.500, 2), 'M3.500 11 1.800 10', 'M8 6 7 4.300', 'M13.500 2.800 13.200 1', 'M20.500 11l1.700.8', 'M16.500 17.300l1 1.600', 'M10.500 20.700l.2 1.800'],
  drop: ['M12 2.500c3 3.800 6.500 7.300 6.500 11.500a6.500 6.500 0 0 1-13 0c0-4.200 3.500-7.700 6.500-11.500Z', 'M9 14.500a3 3 0 0 0 2.500 3'],

  // Places and things
  school: ['M12 3 2 8.500 12 14l10-5.500Z', 'M6 11v5.500c3.500 2.700 8.500 2.700 12 0V11', 'M22 8.500V15'],
  teacher: ['M12 13.500a5 5 0 0 0 5-5V7A5 5 0 0 0 7 7v1.500a5 5 0 0 0 5 5Z', dot(9.800, 8.500, 1.500), dot(14.200, 8.500, 1.500), 'M3.500 21.500a8.500 8.500 0 0 1 17 0', 'M9.500 14 12 18.500 14.500 14'],
  book: ['M12 7v14', 'M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3Z'],
  quiz: ['M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2', 'M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Z', 'M8.500 14l2.500 2.500 4.500-5'],
  kit: ['M4 8h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z', 'M8 8V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', 'M2 13.500h20', 'M8 12v3', 'M16 12v3'],
  headset: ['M5 7h14a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3h-2.500a2 2 0 0 1-1.600-.8l-1.300-1.700a2 2 0 0 0-3.200 0l-1.300 1.700a2 2 0 0 1-1.600.8H5a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3Z', 'M7 11.500h3', 'M14 11.500h3'],
  gamepad: ['M7 6h10a5 5 0 0 1 5 5l-.5 5.500a2.800 2.800 0 0 1-5 1.300L15 16H9l-1.500 1.800a2.800 2.800 0 0 1-5-1.300L2 11a5 5 0 0 1 5-5Z', 'M6 11h4', 'M8 9v4', 'M15 12v.01', 'M18 10v.01'],
  extinguisher: ['M8 9h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z', 'M11.500 9V5', 'M8 3.500 11.500 5H16', 'M11.500 5C7 5 3 6.500 3 12', 'M6 14h11'],
  soap: ['M5 12h14a2 2 0 0 1 2 2v4a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-4a2 2 0 0 1 2-2Z', dot(8, 6.500, 2), dot(14, 4, 1.500), dot(16.500, 8.300, 1), 'M8 16.500h8'],
  door: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'M16 17l5-5-5-5', 'M21 12H9'],
  pin: ['M12 22c4-4.500 7-8 7-12a7 7 0 0 0-14 0c0 4 3 7.500 7 12Z', dot(12, 10, 2.500)],
  tag: ['M12.600 2.600A2 2 0 0 0 11.200 2H4a2 2 0 0 0-2 2v7.200a2 2 0 0 0 .6 1.400l8.700 8.700a2.400 2.400 0 0 0 3.400 0l6.600-6.600a2.400 2.400 0 0 0 0-3.400Z', dot(7.500, 7.500, 0.800)],
  ruler: ['M3 8h18a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z', 'M6 8v3', 'M10 8v4', 'M14 8v3', 'M18 8v4'],
  camera: ['M14.500 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3Z', dot(12, 13, 3)],
  thermometer: ['M14 4v10.500a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z', 'M12 9v8'],
  shield: ['M12 22c5-2 8-4.500 8-9V6a1 1 0 0 0-1-1c-2 0-4.500-1.200-6.200-2.700a1.200 1.200 0 0 0-1.600 0C9.500 3.800 7 5 5 5a1 1 0 0 0-1 1v7c0 4.500 3 7 8 9Z', 'M9 12l2 2 4-4'],
  chart: ['M3 3v16a2 2 0 0 0 2 2h16', 'M7 15l3.500-4.500 3.500 3L19 7'],
  bulb: ['M15 14c.2-1 .7-1.700 1.500-2.500A6 6 0 1 0 6 8c0 1 .2 2.200 1.500 3.500.7.700 1.300 1.500 1.500 2.500', 'M9 18h6', 'M10 22h4'],
  sun: [dot(12, 12, 4), 'M12 2v2', 'M12 20v2', 'M4.900 4.900l1.400 1.400', 'M17.700 17.700l1.400 1.400', 'M2 12h2', 'M20 12h2', 'M6.300 17.700l-1.400 1.400', 'M19.100 4.900l-1.400 1.400'],
  wind: ['M12.800 19.600A2 2 0 1 0 14 16H2', 'M17.500 8a2.500 2.500 0 1 1 2 4H2', 'M9.800 4.400A2 2 0 1 1 11 8H2'],
  ill: [dot(12, 12, 10), 'M8 16.500c2-2 6-2 8 0', 'M8 9l2 1-2 1', 'M16 9l-2 1 2 1'],

  trash: ['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', 'M10 11v6', 'M14 11v6'],
  goggles: ['M4 8h16a2 2 0 0 1 2 2v3a4 4 0 0 1-4 4h-2.500c-1.500 0-2-2-3.500-2s-2 2-3.500 2H6a4 4 0 0 1-4-4v-3a2 2 0 0 1 2-2Z', 'M6 11.500h2.500'],
  nofood: ['M6 3v6a2.500 2.500 0 0 0 5 0V3', 'M8.500 3v18', 'M17.500 14V3c-2.500 1-3.500 4-3.500 7.500V14h3.500v7', 'M2.500 2.500l19 19'],

  // Actions and states
  compass: [dot(12, 12, 10), 'M16.200 7.800l-2.100 6.300-6.300 2.100 2.100-6.300Z'],
  target: [dot(12, 12, 9), dot(12, 12, 4), 'M12 12v.01'],
  hand: ['M18 11V6a2 2 0 0 0-4 0v5', 'M14 10V4a2 2 0 0 0-4 0v2', 'M10 10.500V6a2 2 0 0 0-4 0v8', 'M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.800 0-4.500-.9-6-2.300l-3.600-3.600a2 2 0 0 1 2.800-2.800L7 15'],
  eye: ['M2 12c2-4.500 5.700-7 10-7s8 2.500 10 7c-2 4.500-5.700 7-10 7S4 16.500 2 12Z', dot(12, 12, 3)],
  search: [dot(11, 11, 8), 'M21 21l-4.300-4.300', 'M11 8v6', 'M8 11h6'],
  refresh: ['M3 12a9 9 0 0 1 9-9 9.800 9.800 0 0 1 6.700 2.700L21 8', 'M21 3v5h-5', 'M21 12a9 9 0 0 1-9 9 9.800 9.800 0 0 1-6.700-2.700L3 16', 'M8 16H3v5'],
  volume: ['M11 4.700 6.500 9H3a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h3.500l4.500 4.300Z', 'M16 9a5 5 0 0 1 0 6', 'M19.400 5.600a9 9 0 0 1 0 12.800'],
  mute: ['M11 4.700 6.500 9H3a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h3.500l4.500 4.300Z', 'M22 9l-6 6', 'M16 9l6 6'],
  help: [dot(12, 12, 10), 'M9.100 9a3 3 0 0 1 5.800 1c0 2-2.900 2.500-2.900 4', 'M12 17.500v.01'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  close: ['M18 6 6 18', 'M6 6l12 12'],
  check: ['M20 6 9 17l-5-5'],
  bolt: ['M13 2 4 14h7l-1 8 9-12h-7Z'],
  warn: ['M12 3 2 20.500h20Z', 'M12 9.500v5', 'M12 17.500v.01'],
  award: [dot(12, 8, 6), 'M8.500 13 7 22l5-3 5 3-1.500-9'],
  back: ['M12 19l-7-7 7-7', 'M19 12H5'],
  next: ['M5 12h14', 'M12 5l7 7-7 7'],
  up: ['M18 15l-6-6-6 6'],
  down: ['M6 9l6 6 6-6'],
  left: ['M15 18l-6-6 6-6'],
  right: ['M9 18l6-6-6-6']
};

const TOKEN = new RegExp(`:(${Object.keys(ICONS).join('|')}):`);
const split = label => String(label).split(TOKEN); // text, icon, text, icon, …

const sprite = document.createElement('div');
sprite.hidden = true;
sprite.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${Object.entries(ICONS)
  .map(([name, lines]) => `<symbol id="ic-${name}" viewBox="0 0 24 24"><path d="${lines.join('')}"/></symbol>`)
  .join('')}</svg>`;
document.body.prepend(sprite);

/* ---------------- on the page ---------------- */

export const icon = name => `<svg class="ic" aria-hidden="true"><use href="#ic-${name}"/></svg>`;

const escape = text => text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

/** A label as HTML. */
export const labelHtml = label => split(label).map((part, i) => (i % 2 ? icon(part) : escape(part))).join('');

export function setLabel(element, label) {
  element.innerHTML = labelHtml(label);
}

/** The words of a label alone, for names and running text. */
export const plain = label => split(label).filter((_, i) => i % 2 === 0).join('').replace(/\s+/g, ' ').trim();

/* ---------------- on canvas ---------------- */

const drawn = {};
const sizeOf = ctx => parseFloat(/([\d.]+)px/.exec(ctx.font)[1]);

export function labelWidth(ctx, label) {
  const size = sizeOf(ctx);
  return split(label).reduce((sum, part, i) => sum + (i % 2 ? size * 1.12 : ctx.measureText(part).width), 0);
}

export const hasIcon = name => name in ICONS;

/** One icon centred on a point. */
export function drawIcon(ctx, name, x, y, size, color) {
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.9;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.stroke((drawn[name] ??= new Path2D(ICONS[name].join(''))));
  ctx.restore();
}

/** Like fillText, with the icons drawn in the text's colour and size. */
export function drawLabel(ctx, label, x, y, maxWidth = Infinity) {
  const size = sizeOf(ctx);
  const width = labelWidth(ctx, label);
  const squeeze = Math.min(1, maxWidth / width);
  const { textAlign } = ctx;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(squeeze, 1);
  ctx.translate(textAlign === 'center' ? -width / 2 : textAlign === 'right' ? -width : 0, 0);
  ctx.textAlign = 'left';
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineCap = ctx.lineJoin = 'round';
  const middle = ctx.textBaseline === 'middle' ? -size * 0.04 : -size * 0.35;
  let at = 0;
  split(label).forEach((part, i) => {
    if (i % 2 === 0) {
      ctx.fillText(part, at, 0);
      at += ctx.measureText(part).width;
      return;
    }
    const box = size * 1.12;
    ctx.save();
    ctx.translate(at, middle - box / 2);
    ctx.scale(box / 24, box / 24);
    ctx.lineWidth = 2.2;
    ctx.stroke((drawn[part] ??= new Path2D(ICONS[part].join(''))));
    ctx.restore();
    at += box;
  });
  ctx.restore();
}
