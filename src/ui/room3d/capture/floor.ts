// Where the scan's floor sits under the current line-up, so the panel can say "the scan's floor is
// 0.5 ft above the room's floor" and fix it in one press. The floor is hard to judge from above.
// Pure, no three.js.

/**
 * Height in feet of the scan's floor inside the room's plan, from lined-up points (Design feet).
 * The floor is the lowest dense horizontal slab between -3 and +3 ft: the lowest 0.1 ft bin
 * holding at least half as many points as the densest one. Null with too few points to tell.
 */
export function scanFloorFt(points: Float32Array, room: { widthFt: number; depthFt: number }): number | null {
  const lo = -3;
  const w = 0.1;
  const bins = new Float64Array(60);
  const sums = new Float64Array(60);
  let n = 0;
  for (let i = 0; i + 2 < points.length; i += 3) {
    const x = points[i];
    const y = points[i + 1];
    const z = points[i + 2];
    if (!(x >= 0 && x <= room.widthFt && y >= 0 && y <= room.depthFt)) continue;
    const k = Math.floor((z - lo) / w);
    if (k < 0 || k >= bins.length) continue;
    bins[k]++;
    sums[k] += z;
    n++;
  }
  if (n < 200) return null;
  let max = 0;
  for (const c of bins) max = Math.max(max, c);
  // A slab stands out: several times an even share of the low points.
  if (max < (4 * n) / bins.length) return null;
  for (let k = 0; k < bins.length; k++)
    if (bins[k] * 2 >= max) {
      // The peak may straddle two bins: take the denser neighbour with it.
      const j = k + 1 < bins.length && bins[k + 1] > bins[k] ? k + 1 : k;
      const a = Math.max(0, j - 1);
      const b = Math.min(bins.length - 1, j + 1);
      let c = 0;
      let s = 0;
      for (let t = a; t <= b; t++) {
        c += bins[t];
        s += sums[t];
      }
      return c ? s / c : null;
    }
  return null;
}
