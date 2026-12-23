/** The side of a hill that faces the light, in columns. */
export interface Hill {
  /** The dip to its left, where the light starts. */
  from: number;
  crest: number;
  /** 0 to 1: a barely noticeable bump catches barely any light. */
  strength: number;
}

/** Evens out small bumps, so a hill keeps its shape while snow moves on it. */
function soften(line: Float32Array, start: number, end: number, reach: number) {
  const count = end - start + 1;
  const sums = new Float64Array(count + 1);
  for (let i = 0; i < count; i++) sums[i + 1] = sums[i] + line[start + i];
  const soft = new Float32Array(line.length);
  for (let i = 0; i < count; i++) {
    const a = Math.max(0, i - reach);
    const b = Math.min(count - 1, i + reach);
    soft[start + i] = (sums[b + 1] - sums[a]) / (b - a + 1);
  }
  return soft;
}

/** The hills in an unbroken run of snow, from left to right. */
export function findHills(
  line: Float32Array,
  start: number,
  end: number,
): Hill[] {
  const soft = soften(soften(line, start, end, 7), start, end, 7);
  const hills: Hill[] = [];
  // The bank starts on its way down: that hilltop is out of sight, but still
  // lit. Anywhere else, a sudden start is just where snow was swept away.
  const top = soft[start];
  let past = start;
  while (past < end && past - start < 45 && soft[past] > top * 0.93) past++;
  if (start === 0 && top > 14 && past - start > 3 && soft[past] < top) {
    hills.push({ from: start, crest: past, strength: 1 });
  }
  let dip = start;
  let crest = start;
  const close = () => {
    const rise = soft[crest] - soft[dip];
    const strength = Math.min(1, rise / (1 + soft[crest] * 0.12));
    if (crest - dip > 3 && strength > 0.05) {
      hills.push({ from: dip, crest, strength });
    }
  };
  for (let i = start + 1; i <= end; i++) {
    // Going down by this much ends a hill; less is just an uneven slope.
    const slack = 0.4 + soft[crest] * 0.03;
    if (soft[i] > soft[crest]) {
      crest = i;
    } else if (crest > dip && soft[i] < soft[crest] - slack) {
      close();
      dip = i;
      crest = i;
    } else if (soft[i] < soft[dip]) {
      dip = i;
      crest = i;
    }
  }
  close();
  return hills;
}
