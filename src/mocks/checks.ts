// Stand-in Checks with fixed results for the ultrasound fixture. No camera math here.
// Task B2 builds the real Checks in src/checks/.
import type { CheckResult, RunChecks } from '../contract';
import { IDS } from '../fixtures/ultrasound-lab';
import { cameraLabel } from './util';

export const runChecks: RunChecks = (design) => {
  const results: CheckResult[] = [];

  const missing: string[] = [];
  const sourceIds = new Set(design.sources.map((s) => s.id));
  for (const scene of design.scenes) {
    for (const t of scene.tiles) if (!sourceIds.has(t.sourceId)) missing.push(t.sourceId);
  }
  const tooMany = design.scenes.filter((s) => s.tiles.length > 4).length;
  results.push(
    missing.length || tooMany
      ? {
          checkId: 'references',
          status: 'fail',
          subjectId: design.id,
          message: missing.length
            ? `A Scene uses a Source that does not exist: ${missing.join(', ')}.`
            : 'A Scene has more than four tiles.',
          numbers: { missing: missing.length, scenesOverFour: tooMany },
        }
      : { checkId: 'references', status: 'pass', subjectId: design.id, message: 'Every name in the Design points to something real.', numbers: {} },
  );

  for (const cam of design.cameras) {
    results.push({ checkId: 'reach', status: 'pass', subjectId: cam.id, message: `${cam.label} can reach every target it frames.`, numbers: {} });
    results.push({ checkId: 'one-framing', status: 'pass', subjectId: cam.id, message: `Every View from ${cam.label} fits inside its one framing.`, numbers: {} });
  }

  const hand = design.sources.find((s) => s.id === IDS.srcHand);
  if (hand) {
    results.push(
      hand.cameraId === IDS.camA
        ? {
            checkId: 'crop-sharpness',
            status: 'fail',
            subjectId: hand.id,
            message: 'The probe hand from Camera A is 185 pixels wide. A tile needs 960.',
            numbers: { pixels: 185, needed: 960, distanceFt: 13.4, frameWidthFt: 17.3 },
          }
        : {
            checkId: 'crop-sharpness',
            status: 'pass',
            subjectId: hand.id,
            message: `The probe hand from ${cameraLabel(design, hand.cameraId)} is 2182 pixels wide. A tile needs 960.`,
            numbers: { pixels: 2182, needed: 960, distanceFt: 13.6, zoom: 12 },
          },
    );
  }

  if (design.sources.some((s) => s.id === IDS.srcBoard)) {
    results.push({
      checkId: 'legibility',
      status: 'warn',
      subjectId: IDS.srcBoard,
      message: 'Whiteboard writing from Camera A is 18 pixels tall. Letters 2 inches or taller would read well.',
      numbers: { pixels: 18, needed: 20, distanceFt: 20.4, textHeightIn: 1.5 },
    });
  }

  if (design.sources.some((s) => s.id === IDS.srcRoom)) {
    results.push({
      checkId: 'keep-out',
      status: 'pass',
      subjectId: IDS.srcRoom,
      message: 'The corridor door is trimmed out of the Room View.',
      numbers: {},
    });
  }

  return results;
};
