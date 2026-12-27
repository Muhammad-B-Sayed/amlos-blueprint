import { describe, expect, it } from 'vitest';
import { CROP_MARGIN, type Design } from '../contract';
import { FIXTURES } from '../fixtures';
import { IDS, ultrasoundLab } from '../fixtures/ultrasound-lab';
import { describeOperations, diffDesigns, privacyRows } from '.';
import { framingAim } from '../checks';
import { widenedRoom } from '../checks/test-designs';
import { aimPoint, boxInFrame, boxTouchesRect, clampRectToFrame, letterPixels, targetRectPx } from '../optics';

const fresh = (): Design => structuredClone(ultrasoundLab);

/** The fixture after "Zoom Camera B on the hand": built here so the test does not depend on the fixes module. */
function afterFix(): Design {
  const d = fresh();
  d.sources.find((s) => s.id === IDS.srcHand)!.cameraId = IDS.camB;
  for (const cam of d.cameras) {
    const f = cam.framings.find((x) => x.sceneId === IDS.sceneScanning)!;
    if (cam.id === IDS.camB) {
      f.targetIds = [IDS.tgtHand];
      f.zoom = 12;
    } else {
      f.targetIds = f.targetIds.filter((t) => t !== IDS.tgtHand);
    }
  }
  return d;
}

const ADDRESS = /https?:|\/\w|\bapi\b|endpoint|\.json|:\d{2,}/i;

describe('describeOperations', () => {
  it('covers all three blocks with unique ids and no addresses', () => {
    const ops = describeOperations(fresh());
    expect(new Set(ops.map((o) => o.block))).toEqual(new Set(['camera', 'hub', 'edge']));
    expect(new Set(ops.map((o) => o.id)).size).toBe(ops.length);
    for (const o of ops) {
      expect(o.text.startsWith(`${o.block[0].toUpperCase()}${o.block.slice(1)}: `)).toBe(true);
      expect(o.text).not.toMatch(ADDRESS);
    }
  });

  it('lists the console feed as a UVC capture source, assumed', () => {
    const op = describeOperations(fresh()).find((o) => o.id === `op-source-${IDS.srcScan}`)!;
    expect(op.text).toContain('UVC');
    expect(op.assumed).toBe(true);
  });

  it('marks only guesses as assumed', () => {
    const assumed = describeOperations(fresh()).filter((o) => o.assumed);
    expect(assumed.map((o) => o.id).sort()).toEqual(['op-refocus', `op-source-${IDS.srcScan}`].sort());
  });

  it('follows the fix: Camera B makes the probe hand at 12x', () => {
    const texts = describeOperations(afterFix()).map((o) => o.text);
    expect(texts).toContain('Camera: turn Camera B into a Source for the probe hand');
    expect(texts).toContain('Camera: for Scanning, aim Camera B (PTZ) at the probe hand, zoomed to 12x');
    expect(texts).toContain('Camera: for Scanning, aim Camera A (PTZ) at the room and the whiteboard, zoomed to 1x');
  });

  it('describes Permission levels and pinned tiles', () => {
    const texts = describeOperations(fresh()).map((o) => o.text);
    expect(texts.some((t) => t.startsWith('Edge: offer the Briefing Mode') && t.includes('see the fixed Scene only'))).toBe(true);
    expect(texts.some((t) => t.startsWith('Edge: offer the Scanning Mode') && t.includes('can choose and arrange'))).toBe(true);
    expect(texts.some((t) => t.includes('the probe hand and the scan image pinned'))).toBe(true);
  });
});

describe('privacyRows', () => {
  it('has one row per camera and Source, each on the customer network, none recording', () => {
    const d = fresh();
    const rows = privacyRows(d);
    expect(rows.map((r) => r.subjectId)).toEqual([...d.cameras.map((c) => c.id), ...d.sources.map((s) => s.id)]);
    for (const r of rows) expect(r.records).toBe(false);
    for (const r of rows.filter((x) => x.subjectId.startsWith('cam'))) expect(r.watchers).toContain('stays on your own network');
  });

  it('says who watches each Source and in which Modes', () => {
    const rows = privacyRows(fresh());
    const trainer = rows.find((r) => r.subjectId === IDS.srcTrainer)!;
    expect(trainer.watchers).toBe('The trainer and trainees in Briefing.');
    const hand = rows.find((r) => r.subjectId === IDS.srcHand)!;
    expect(hand.watchers).toMatch(/in Scanning\./);
    expect(hand.sees).toBe("The probe hand, cut from Camera A's picture. It shows a person's hands, so it is personal information.");
  });

  it('follows the fix', () => {
    const rows = privacyRows(afterFix());
    expect(rows.find((r) => r.subjectId === IDS.srcHand)!.sees).toBe("The probe hand, cut from Camera B's picture. It shows a person's hands, so it is personal information.");
    expect(rows.find((r) => r.subjectId === IDS.camB)!.sees).toMatch(/the probe hand in Scanning/);
    expect(rows.find((r) => r.subjectId === IDS.camA)!.sees).not.toMatch(/probe hand in Scanning/);
  });

  it("says what is in each camera's own picture and, apart from that, that no View shows the Keep-out area", () => {
    const rows = privacyRows(fresh());
    const camA = rows.find((r) => r.subjectId === IDS.camA)!.sees;
    expect(camA).toContain('The corridor door is in its picture in Scanning. No View from this camera shows it.');
    expect(camA).not.toMatch(/Kept out/);
    expect(rows.find((r) => r.subjectId === IDS.camB)!.sees).not.toMatch(/corridor door/i);
    expect(rows.find((r) => r.subjectId === IDS.srcRoom)!.sees).toBe(
      "The room, cut from Camera A's picture, trimmed to leave out the corridor door. People in the room show in it, so treat it as personal information.",
    );
    expect(rows.find((r) => r.subjectId === IDS.srcHand)!.sees).not.toMatch(/corridor door/);
  });

  it('names a Keep-out area on a camera row only when the optics put it in that picture, in every Design', () => {
    for (const d of Object.values(FIXTURES)) {
      const rows = privacyRows(d);
      for (const cam of d.cameras) {
        const sees = rows.find((r) => r.subjectId === cam.id)!.sees;
        for (const k of d.room.keepOut) {
          const inFrame = cam.framings.some((f) => {
            const aim = framingAim(d, f);
            return aim !== null && boxInFrame(cam, aim, f.zoom, k) !== 'none';
          });
          expect(sees.toLowerCase().includes(k.label.toLowerCase()), `${d.id} ${cam.id} ${k.id}`).toBe(inFrame);
        }
      }
    }
    // The shelf of unreleased parts is in no camera's picture, so no row names it.
    for (const r of privacyRows(FIXTURES['design-review'])) expect(r.sees).not.toMatch(/shelf/i);
  });

  it('says so when a View does show the Keep-out area', () => {
    const camA = privacyRows(widenedRoom()).find((r) => r.subjectId === IDS.camA)!.sees;
    expect(camA).toContain('It shows in the room View in Scanning, which fails its Check.');
    expect(camA).not.toContain('No View shows it');
  });

  it('calls a camera that films a person, hands, the room or a presenter at the board personal information', () => {
    const rows = privacyRows(fresh());
    expect(rows.find((r) => r.subjectId === IDS.camB)!.sees).toContain('It films the trainer, so its video is personal information.');
    expect(rows.find((r) => r.subjectId === IDS.camA)!.sees).toContain(
      'It films the probe hand, people in the room and the person at the whiteboard, so its video is personal information.',
    );
    const classroom = privacyRows(FIXTURES.classroom);
    expect(classroom.find((r) => r.subjectId === 'cam-b')!.sees).toContain('It films the lecturer');
    expect(classroom.find((r) => r.subjectId === 'cam-a')!.sees).toContain(
      'It films the person at the blackboard, so treat its video as personal information.',
    );
    expect(classroom.find((r) => r.subjectId === 'cam-bench')!.sees).toContain(
      'It films the hands at the bench, so its video is personal information.',
    );
    for (const r of privacyRows(FIXTURES['design-review'])) expect(r.sees).not.toMatch(/personal information/);
  });

  it('says on each Source row when its View shows a person or a person\'s hands', () => {
    const rows = privacyRows(fresh());
    const sees = (rs: typeof rows, id: string) => rs.find((r) => r.subjectId === id)!.sees;
    expect(sees(rows, IDS.srcHand)).toContain("It shows a person's hands, so it is personal information.");
    expect(sees(rows, IDS.srcBoard)).toContain('The presenter is drawn see-through in front of the board and can still be recognised, so treat it as personal information.');
    expect(sees(rows, IDS.srcTrainer)).toContain('This is video of a person, so it is personal information.');
    for (const id of [IDS.srcScan, IDS.srcSlides]) expect(sees(rows, id)).not.toMatch(/personal information/);
    const classroom = privacyRows(FIXTURES.classroom);
    expect(sees(classroom, 'src-bench-hands')).toContain("It shows a person's hands");
    expect(sees(classroom, 'src-blackboard')).toContain('The presenter is drawn see-through in front of the board');
    expect(sees(classroom, 'src-lecturer')).toContain('This is video of a person');
    for (const id of ['src-bench', 'src-ph-meter', 'src-slides']) expect(sees(classroom, id), id).not.toMatch(/personal information/);
  });
});

describe('Keep-out and logo steps', () => {
  it('names the camera Sources cut from a picture that takes in the Keep-out area, and claims no SDK enforcement', () => {
    const ops = describeOperations(fresh());
    const ko = ops.filter((o) => o.id.startsWith('op-keepout-'));
    expect(ko.map((o) => o.text)).toEqual([
      "Camera: cut the probe hand, the room and the whiteboard from Camera A's picture, which takes in the corridor door in Scanning. This Design's choice of crop keeps it out of each View",
    ]);
    expect(ops.some((o) => /every Source/.test(o.text))).toBe(false);
    for (const o of ko) {
      expect(o.text).not.toMatch(/scan image|slides|trainer/);
      if (/SDK|enforce/i.test(o.text)) expect(o.assumed).toBe(true);
    }
  });

  it('says the crop fails when a View shows the area, and skips areas no camera sees', () => {
    const ko = describeOperations(widenedRoom()).find((o) => o.id.startsWith('op-keepout-'))!;
    expect(ko.text).toContain("This Design's crop does not yet keep the corridor door out of the room, so its Keep-out Check fails");
    expect(describeOperations(FIXTURES['design-review']).some((o) => o.id.startsWith('op-keepout-'))).toBe(false);
    expect(describeOperations(FIXTURES.classroom).filter((o) => o.id.startsWith('op-keepout-')).map((o) => o.id)).toEqual([
      'op-keepout-ko-seating-cam-a',
      'op-keepout-ko-seating-cam-bench',
    ]);
    expect(describeOperations(FIXTURES.classroom).find((o) => o.id === 'op-keepout-ko-seating-cam-a')!.text).toContain(
      "from Camera A's picture, which takes in part of the student seating in Lecture and Lab.",
    );
  });

  it('shows the logo step only when the Design has a logo', () => {
    const d = fresh();
    expect(d.brand.logoAssetId).toBeNull();
    expect(describeOperations(d).some((o) => o.id === 'op-logo')).toBe(false);
    d.brand.logoAssetId = 'asset-logo';
    expect(describeOperations(d).find((o) => o.id === 'op-logo')!.text).toBe('Edge: show the Halden Vale Ultrasound logo in the top right corner');
  });
});

describe('Role wording', () => {
  it('names the one trainer in the singular and trainees in the plural', () => {
    const ops = describeOperations(fresh()).map((o) => o.text);
    expect(ops).toContain('Edge: offer the Briefing Mode, where the trainer and trainees see the fixed Scene only');
    const d = fresh();
    d.modes[0].permission[IDS.roleTrainee] = 'choose';
    d.modes[0].offeredSourceIds = [IDS.srcSlides];
    expect(describeOperations(d).find((o) => o.id === `op-mode-${d.modes[0].id}`)!.text).toContain('where the trainer sees the fixed Scene only');
    const b = fresh();
    b.modes[1].permission[IDS.roleTrainer] = 'locked';
    expect(diffDesigns(fresh(), b)).toContain('The trainer can no longer change their screen in Scanning.');
  });

  it('joins Roles that watch in different Modes with commas', () => {
    const rows = privacyRows(FIXTURES['design-review']);
    const connector = rows.find((r) => r.subjectId === 'src-connector')!;
    expect(connector.watchers).toBe('The review lead and engineers in Walkthrough and Open review, and suppliers in Open review.');
  });
});

describe('diffDesigns', () => {
  it('finds nothing between equal Designs, and ignores version and status', () => {
    const b = fresh();
    b.version = 7;
    b.status = 'approved';
    expect(diffDesigns(fresh(), b)).toEqual([]);
  });

  it('describes the fix in one sentence', () => {
    expect(diffDesigns(fresh(), afterFix())).toEqual(['The probe hand now comes from Camera B, zoomed to 12x (was Camera A).']);
  });

  it('describes Permission, tiles, Pinned flags, Views, logo, notes and Keep-out changes', () => {
    const b = fresh();
    b.modes.find((m) => m.id === IDS.modeScanning)!.permission[IDS.roleTrainee] = 'choose';
    b.modes.find((m) => m.id === IDS.modeScanning)!.offeredSourceIds = [IDS.srcRoom, IDS.srcBoard];
    const scanning = b.scenes.find((s) => s.id === IDS.sceneScanning)!;
    scanning.tiles[2].pinned = true;
    scanning.tiles[3] = { sourceId: IDS.srcSlides, pinned: false };
    b.brand.logoCorner = 'bl';
    b.notes.push('Recording stays off.');
    b.room.keepOut[0].widthFt = 4;
    expect(diffDesigns(fresh(), b)).toEqual([
      'The Keep-out area at the corridor door now runs 20 to 24 ft from the left wall (was 20 to 23.4 ft).',
      'The room tile in Scanning is now pinned, so trainees cannot move or swap it.',
      'The fourth tile in Scanning now shows the slides instead of the whiteboard.',
      'Scanning no longer offers the slides.',
      'Trainees can now choose Views in Scanning, not arrange them.',
      'The logo moved from the top right to the bottom left corner.',
      'New note: "Recording stays off."',
    ]);
  });

  it('describes cameras and Sources added, moved and removed', () => {
    const b = fresh();
    b.cameras.push({ id: 'cam-x', label: 'Camera C', model: 'CR-N300', xFt: 13, yFt: 8, zFt: 10, framings: [] });
    b.cameras.find((c) => c.id === IDS.camB)!.zFt = 8;
    b.sources = b.sources.filter((s) => s.id !== IDS.srcTrainer);
    b.sources.push({ id: 'src-x', label: 'Bed', block: 'camera', kind: 'crop', cameraId: 'cam-x', art: 'room' });
    const lines = diffDesigns(fresh(), b);
    expect(lines).toContain('Camera C was added, 13 ft from the left wall and 8 ft from the front wall, 10 ft high.');
    expect(lines).toContain('Camera B moved to 0 ft from the left wall and 8 ft from the front wall, 8 ft high.');
    expect(lines).toContain('The trainer was removed as a Source.');
    expect(lines).toContain('The bed was added as a Source, a camera view from Camera C.');
  });

  it('describes a zoom change on its own', () => {
    const b = fresh();
    const f = b.cameras.find((c) => c.id === IDS.camA)!.framings.find((x) => x.sceneId === IDS.sceneBriefing)!;
    const was = f.zoom;
    f.zoom = was + 1;
    expect(diffDesigns(fresh(), b)).toEqual([`In Briefing, Camera A now zooms to ${was + 1}x (was ${was}x).`]);
  });
});

describe('any Design', () => {
  const all = Object.values(FIXTURES);
  it('runs on every template Design and every pair', () => {
    for (const d of all) {
      expect(describeOperations(d).length).toBeGreaterThan(0);
      expect(privacyRows(d).length).toBe(d.cameras.length + d.sources.length);
      expect(diffDesigns(d, structuredClone(d))).toEqual([]);
      for (const o of describeOperations(d)) expect(o.text).not.toMatch(ADDRESS);
      for (const other of all) expect(() => diffDesigns(d, other)).not.toThrow();
    }
  });
});

describe('fixture modelling assumptions', () => {
  it('classroom says standing students may appear in the blackboard View, worked out from the optics', () => {
    const d = FIXTURES.classroom;
    const camA = d.cameras.find((c) => c.id === 'cam-a')!;
    const board = d.room.targets.find((t) => t.id === 'tgt-blackboard')!;
    const seating = d.room.keepOut[0];
    const aim = aimPoint([board]);
    const crop = clampRectToFrame(targetRectPx(camA, aim, 2, board, CROP_MARGIN)!);
    // Seated height (4.5 ft) stays clear of the blackboard crop; standing height (6 ft) enters it.
    expect(seating.heightFt).toBe(4.5);
    expect(boxTouchesRect(camA, aim, 2, seating, crop)).toBe(false);
    expect(boxTouchesRect(camA, aim, 2, { ...seating, heightFt: 6 }, crop)).toBe(true);

    const rows = privacyRows(d);
    const camRow = rows.find((r) => r.subjectId === 'cam-a')!;
    expect(camRow.sees).toContain('No View from this camera shows it.');
    expect(camRow.sees).toContain(
      'The student seating is taken as 4.5 ft high, the height of seated people. People who stand or walk through it may appear in the blackboard View in Lecture.',
    );
    // Standing-height areas get no such note.
    for (const key of ['hands-on-training', 'design-review'] as const) {
      expect(privacyRows(FIXTURES[key]).some((r) => /stand or walk/.test(r.sees)), key).toBe(false);
    }
    // The note follows the Design: raise the seating to standing height and it goes.
    const tall = structuredClone(d);
    tall.room.keepOut[0].heightFt = 6;
    expect(privacyRows(tall).some((r) => /stand or walk/.test(r.sees))).toBe(false);
  });

  it('puts the see-through presenter in the Camera steps for whiteboard and blackboard Sources only', () => {
    const classOps = describeOperations(FIXTURES.classroom);
    const step = classOps.find((o) => o.id === 'op-see-through-src-blackboard');
    expect(step).toMatchObject({
      block: 'camera',
      assumed: false,
      text: 'Camera: show the presenter see-through in front of the blackboard, so viewers can read the board through them',
    });
    expect(describeOperations(FIXTURES['hands-on-training']).some((o) => o.id === `op-see-through-${IDS.srcBoard}`)).toBe(true);
    expect(describeOperations(FIXTURES['design-review']).some((o) => o.id.startsWith('op-see-through-'))).toBe(false);
  });

  it('design review states the 1.5 in text-height assumption on printed test charts and site check', () => {
    const d = FIXTURES['design-review'];
    const camC = d.cameras.find((c) => c.id === 'cam-c')!;
    const charts = d.room.targets.find((t) => t.id === 'tgt-charts')!;
    // Default 1.5 in passes at 46 px, while 0.5 in printed chart text falls below the 20 px pass threshold.
    expect(letterPixels(camC, 3, charts, 1.5)).toBeGreaterThanOrEqual(20);
    expect(letterPixels(camC, 3, charts, 0.5)).toBeLessThan(20);

    const line = d.assumptions.find((a) => /1\.5\s*inch/i.test(a) && /chart/i.test(a));
    expect(line).toBeDefined();
    expect(line).toMatch(/integrator/i);
    expect(line).toMatch(/on site/i);
  });
});
