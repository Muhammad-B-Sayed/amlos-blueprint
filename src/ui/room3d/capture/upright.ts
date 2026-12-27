// A first guess at which way is up in a scan file, before any line-up. Pure, no three.js.
// Rooms are wider than they are tall, so the up axis is the one of y and z with the smaller
// spread. Furniture, floors and people's things sit low, so most points lie below the middle of
// the room's height: if they lie above it, the file is upside down.
import type { Upright } from './lineup';

function spread(values: Float64Array): { lo: number; hi: number; median: number } {
  const s = Float64Array.from(values).sort();
  const at = (q: number) => s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
  return { lo: at(0.02), hi: at(0.98), median: at(0.5) };
}

/** Best guess for raw scan points (x, y, z triples in file units). Falls back to y-up. */
export function guessUpright(raw: Float32Array, maxPoints = 50_000): Upright {
  const n = Math.floor(raw.length / 3);
  if (n < 50) return 'y-up';
  const stride = Math.max(1, Math.ceil(n / maxPoints));
  const m = Math.ceil(n / stride);
  const ys = new Float64Array(m);
  const zs = new Float64Array(m);
  let k = 0;
  for (let i = 0; i < n; i += stride, k++) {
    ys[k] = raw[3 * i + 1];
    zs[k] = raw[3 * i + 2];
  }
  const y = spread(ys.subarray(0, k));
  const z = spread(zs.subarray(0, k));
  const useZ = z.hi - z.lo < y.hi - y.lo;
  const s = useZ ? z : y;
  // Below the middle in file axes means "up is +axis".
  const low = s.median < (s.lo + s.hi) / 2;
  if (useZ) return low ? 'z-up' : 'z-down';
  return low ? 'y-up' : 'y-down';
}
