// Designs for tests only: the fixture changed so a Check fails.
import type { Design } from '../contract';
import { ultrasoundLab, IDS } from '../fixtures/ultrasound-lab';

/** The fixture with the Room View widened to run across the corridor door. */
export function widenedRoom(): Design {
  const d = structuredClone(ultrasoundLab);
  const room = d.room.targets.find((t) => t.id === IDS.tgtRoom)!;
  room.xFt = 12.5;
  room.widthIn = 276; // 23 ft, so it runs from 1 ft to 24 ft along the front wall
  return d;
}
