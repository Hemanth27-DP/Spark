/**
 * Text recognition does not know the ₹ sign. It reads ₹2,500 as 72,500 and ₹850 as 3850.
 * So this looks at the picture itself: it checks whether the first character has the two
 * bars that only ₹ has, and counts how many digits are really drawn after it.
 */
/** Dark (or light) shapes in a word, from left to right, as separate characters. */
function findShapes({ data, width, height }, { x0, y0, x1, y1 }) {
  const left = Math.max(0, x0 - 2);
  const top = Math.max(0, y0 - 2);
  const w = Math.min(width, x1 + 2) - left;
  const h = Math.min(height, y1 + 2) - top;
  const grey = (x, y) => data[((top + y) * width + left + x) * 4];
  let low = 255;
  let high = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { low = Math.min(low, grey(x, y)); high = Math.max(high, grey(x, y)); }
  if (high - low < 60) return null;
  const middle = (low + high) / 2;
  let dark = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (grey(x, y) < middle) dark++;
  const inkIsDark = dark < (w * h) / 2;
  const ink = (x, y) => (grey(x, y) < middle) === inkIsDark;

  // Follow connected ink, so slanted neighbours that share a column stay apart
  const seen = new Uint8Array(w * h);
  const shapes = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || !ink(start % w, Math.floor(start / w))) continue;
    const shape = { x0: w, x1: 0, y0: h, y1: 0, pixels: new Set() };
    const queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const at = queue.pop();
      const x = at % w;
      const y = (at - x) / w;
      shape.pixels.add(at);
      shape.x0 = Math.min(shape.x0, x); shape.x1 = Math.max(shape.x1, x);
      shape.y0 = Math.min(shape.y0, y); shape.y1 = Math.max(shape.y1, y);
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1], [x - 1, y - 1], [x + 1, y - 1], [x - 1, y + 1], [x + 1, y + 1]]) {
        const next = ny * w + nx;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && !seen[next] && ink(nx, ny)) { seen[next] = 1; queue.push(next); }
      }
    }
    shapes.push(shape);
  }
  const tallest = Math.max(...shapes.map((s) => s.y1 - s.y0 + 1));
  // Digits and ₹ are full height; commas, dots, plus and minus are not
  return shapes.filter((s) => s.y1 - s.y0 + 1 >= tallest * 0.7).sort((a, b) => a.x0 - b.x0).map((s) => ({ ...s, w }));
}

/** ₹ has two wide horizontal bars in its upper half with a narrower part between them. No digit has. */
function isRupee(shape) {
  const height = shape.y1 - shape.y0 + 1;
  const width = shape.x1 - shape.x0 + 1;
  if (height < 8 || width < 5) return false;
  const filled = [];
  for (let y = shape.y0; y <= shape.y0 + height * 0.55; y++) {
    // The longest unbroken run of ink on this row
    let run = 0;
    let best = 0;
    for (let x = shape.x0; x <= shape.x1; x++) {
      run = shape.pixels.has(y * shape.w + x) ? run + 1 : 0;
      best = Math.max(best, run);
    }
    filled.push(best / width);
  }
  // Between the bars ₹ is open on the left. A 5 is closed there.
  const openLeft = (row) => { for (let x = shape.x0; x < shape.x0 + width * 0.25; x++) if (shape.pixels.has((shape.y0 + row) * shape.w + x)) return false; return true; };
  const bars = [];
  filled.forEach((share, i) => {
    if (share < 0.8) return;
    if (bars.length && bars.at(-1).end === i - 1) bars.at(-1).end = i;
    else bars.push({ start: i, end: i });
  });
  if (bars.length !== 2 || bars[0].start > height * 0.15) return false;
  for (let row = bars[0].end + 1; row < bars[1].start; row++) if (openLeft(row) && filled[row] < 0.6) return true;
  return false;
}

/**
 * Looks at one word of a picture.
 * -> null when it does not start with ₹
 * -> { digits, box } the number of digits drawn after the sign, and where they are
 */
function findRupee(picture, box) {
  const shapes = findShapes(picture, box);
  if (!shapes || shapes.length < 2 || shapes.length > 12 || !isRupee(shapes[0])) return null;
  const left = Math.max(0, box.x0 - 2);
  return { digits: shapes.length - 1, box: { ...box, x0: left + Math.floor((shapes[0].x1 + shapes[1].x0) / 2) } };
}

module.exports = { findRupee };
