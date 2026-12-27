// Plain-code layout problems in a Design the model wrote: things outside the room, cameras
// floating away from every wall and the ceiling, and a resized room whose targets still sit
// where the template put them. They go to the model in the one repair pass. They are soft:
// a Design that still has them after the repair is shown anyway, because the Checks and the
// integrator's measurements catch the rest.
import type { Design } from '../contract';

/** How far a camera may sit from a wall or the ceiling, in feet. */
export const MOUNT_SLACK_FT = 1;
const EPS = 0.01;

const ft = (n: number) => String(Math.round(n * 10) / 10);
const at = (x: number, y: number, z?: number) => `(${ft(x)}, ${ft(y)}${z === undefined ? '' : `, ${ft(z)}`})`;

function outside(v: number, max: number): boolean {
  return v < -EPS || v > max + EPS;
}

/**
 * Layout problems, in the style of the reference errors. With `template`, the Design it was
 * drafted from, it also flags a room resized by more than a quarter whose targets mostly kept
 * the template's places.
 */
export function layoutErrors(d: Design, template?: Design): string[] {
  const { widthFt: W, depthFt: D, ceilingFt: C } = d.room;
  const room = `the ${ft(W)} by ${ft(D)} ft room with a ${ft(C)} ft ceiling`;
  const errors: string[] = [];

  for (const t of d.room.targets) {
    if (outside(t.xFt, W) || outside(t.yFt, D) || outside(t.zFt, C)) {
      errors.push(`Target ${t.label} is at ${at(t.xFt, t.yFt, t.zFt)}, outside ${room}.`);
    }
  }
  for (const k of d.room.keepOut) {
    if (k.xFt < -EPS || k.yFt < -EPS || k.xFt + k.widthFt > W + EPS || k.yFt + k.depthFt > D + EPS || k.heightFt > C + EPS) {
      errors.push(
        `Keep-out area ${k.label} runs from ${at(k.xFt, k.yFt)} to ${at(k.xFt + k.widthFt, k.yFt + k.depthFt)} and is ${ft(k.heightFt)} ft high, outside ${room}.`,
      );
    }
  }
  for (const c of d.cameras) {
    if (outside(c.xFt, W) || outside(c.yFt, D) || outside(c.zFt, C)) {
      errors.push(`${c.label} is at ${at(c.xFt, c.yFt, c.zFt)}, outside ${room}.`);
      continue;
    }
    const gap = Math.min(c.xFt, W - c.xFt, c.yFt, D - c.yFt, C - c.zFt);
    if (gap > MOUNT_SLACK_FT + EPS) {
      errors.push(
        `${c.label} is at ${at(c.xFt, c.yFt, c.zFt)}, ${ft(gap)} ft from the nearest wall or the ceiling. Mount it on a wall or the ceiling, within ${MOUNT_SLACK_FT} ft, unless the customer asked for a stand.`,
      );
    }
  }

  if (template) {
    const old = template.room;
    const resized = Math.abs(W - old.widthFt) / old.widthFt > 0.25 || Math.abs(D - old.depthFt) / old.depthFt > 0.25;
    const kept = d.room.targets.filter((t) =>
      old.targets.some((o) => Math.abs(o.xFt - t.xFt) < EPS && Math.abs(o.yFt - t.yFt) < EPS),
    );
    if (resized && d.room.targets.length > 0 && kept.length * 2 > d.room.targets.length) {
      errors.push(
        `The room is now ${ft(W)} by ${ft(D)} ft instead of the template's ${ft(old.widthFt)} by ${ft(old.depthFt)} ft, but ${kept.length} of ${d.room.targets.length} targets kept the template's x and y. Place them in the new room.`,
      );
    }
  }
  return errors;
}
