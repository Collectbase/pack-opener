/**
 * Where the cards lie, in css px. A slot is a card's middle, its width, and
 * how it is turned on the table: `{x, y, width, height, rotation}`. Pure maths.
 */
/** A stage narrower than this has its cards in a row to scroll rather than all on a table. */
const NARROW_PX = 640;
/** So does a wider one whose table would leave the cards narrower than this, if a row makes them this much larger. */
const SMALL_PX = 130;
const LARGER = 1.25;
/** Up to so many cards lie in one row; more lie in one or in two, whichever leaves them larger. */
const ONE_ROW = 3;
/** Between neighbours on the table, in card widths, and the share of the stage and of its band the cards may take. */
const GAP = 0.12;
const ACROSS = 0.86;
const DOWN = 0.86;
/** Room under a card for its tier and price: in card widths, and the least of it in css px. */
const LABEL = 0.34;
const LABEL_MIN = 34;
/** The widest a card is laid, in css px. */
const WIDEST = 260;
const WIDEST_ALONE = 340;
/**
 * The row: its middle card against the stage's width, and with what is written under it against the band's height; how much smaller a card is for every one
 * it stands away from the middle, and how close they stand, 1 being edge to edge.
 */
const MIDDLE = 0.62;
const MIDDLE_DOWN = 0.92;
const SHRINK = 0.28;
const CLOSE = 1.03;

/** The part of the stage the host left free. */
export function bandOf(screen, layout) {
  const top = layout.stage?.reserveTop ?? 0;
  return {top, height: Math.max(1, screen.height - top - (layout.stage?.reserveBottom ?? 0))};
}

/** `count` cards on a table: in how many columns and rows, and how wide each. */
function tableOf(count, screen, band, aspect) {
  const single = tableIn(count, count, screen, band, aspect);
  if (count <= ONE_ROW) return single;
  const double = tableIn(Math.ceil(count / 2), count, screen, band, aspect);
  return single.width > double.width ? single : double;
}

function tableIn(columns, count, screen, band, aspect) {
  const rows = Math.ceil(count / columns);
  const across = (screen.width * ACROSS) / (columns + GAP * (columns - 1));
  const down = (band.height * DOWN) / (rows * (1 / aspect + LABEL) + GAP * (rows - 1));
  return {columns, rows, width: Math.min(across, down, count === 1 ? WIDEST_ALONE : WIDEST)};
}

/** `row` or `table` for `count` cards; a card alone makes no row. */
export function layFor(lay, count, screen, band, aspect) {
  if (count < 2) return 'table';
  if (lay === 'row' || lay === 'table') return lay;
  if (screen.width < NARROW_PX) return 'row';
  const {width} = tableOf(count, screen, band, aspect);
  return width < SMALL_PX && middleOf(screen, band, aspect).width > width * LARGER ? 'row' : 'table';
}

export function tableSlots(count, screen, band, aspect) {
  const {columns, rows, width} = tableOf(count, screen, band, aspect);
  const height = width / aspect;
  const room = Math.max(LABEL_MIN, width * LABEL);
  const pitch = height + room + width * GAP;
  const top = band.top + (band.height - rows * pitch + width * GAP) / 2;
  return Array.from({length: count}, (_, i) => {
    const row = Math.floor(i / columns);
    const inRow = Math.min(columns, count - row * columns);
    const x = screen.width / 2 + (i - row * columns - (inRow - 1) / 2) * width * (1 + GAP);
    return {x, y: top + row * pitch + height / 2, width, height, rotation: 0};
  });
}

/** The size of a row's middle card. */
export function middleOf(screen, band, aspect) {
  const down = band.height * MIDDLE_DOWN;
  const width = Math.min(screen.width * MIDDLE, down / (1 / aspect + LABEL), (down - LABEL_MIN) * aspect, WIDEST_ALONE);
  return {width, height: width / aspect};
}

/** From a row's middle card to the next, in px. */
export const pitchOf = width => (Math.log(1 + SHRINK) / SHRINK) * width * CLOSE;

/**
 * `count` cards in one line, the one the row is scrolled to (`at`, see
 * `Row`) large in the middle, the others smaller the further off they
 * stand, out past the stage's edges.
 */
export function rowSlots(count, screen, band, aspect, at) {
  const middle = middleOf(screen, band, aspect);
  const room = Math.max(LABEL_MIN, middle.width * LABEL);
  const y = band.top + (band.height - room) / 2;
  return Array.from({length: count}, (_, i) => {
    const off = i - at;
    const smaller = 1 + SHRINK * Math.abs(off);
    // The sizes shrink as 1 / smaller, so the places are what that adds up to: every pair stands as close
    const x = screen.width / 2 + ((Math.sign(off) * Math.log(smaller)) / SHRINK) * middle.width * CLOSE;
    return {x, y, width: middle.width / smaller, height: middle.height / smaller, rotation: 0};
  });
}

/** Where a card brought up large stands. */
export function zoomSlot(screen, band, aspect) {
  const width = Math.min(screen.width * 0.78, band.height * 0.84 * aspect, 460);
  return {x: screen.width / 2, y: band.top + band.height / 2, width, height: width / aspect, rotation: 0};
}

/** Whether (x, y) is on the card lying in `slot`, `scale` times its size. */
export function covers(slot, x, y, scale = 1) {
  const cos = Math.cos(-slot.rotation);
  const sin = Math.sin(-slot.rotation);
  const dx = x - slot.x;
  const dy = y - slot.y;
  return (
    Math.abs(dx * cos - dy * sin) <= (slot.width * scale) / 2 && Math.abs(dx * sin + dy * cos) <= (slot.height * scale) / 2
  );
}

/** The box round every slot. */
export function boxOf(slots) {
  const left = Math.min(...slots.map(s => s.x - s.width / 2));
  const right = Math.max(...slots.map(s => s.x + s.width / 2));
  const top = Math.min(...slots.map(s => s.y - s.height / 2));
  const bottom = Math.max(...slots.map(s => s.y + s.height / 2));
  return {left, top, right, bottom, width: right - left, height: bottom - top};
}
