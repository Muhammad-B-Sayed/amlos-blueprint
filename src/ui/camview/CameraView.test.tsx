import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import type { Design } from "../../contract";
import { runChecks } from "../../checks";
import { proposeFixes } from "../../fixes";
import { fixtureFor } from "../../fixtures";
import { IDS, ultrasoundLab } from "../../fixtures/ultrasound-lab";
import { CR_N300 } from "../../optics";
import { CameraView } from "./CameraView";
import { cameraViewModel, defaultCameraId, overlaps } from "./layout";

function applyZoomBFix(design: Design): Design {
  const failed = runChecks(design).find((c) => c.status === "fail")!;
  return proposeFixes(design, failed)[0].apply(design);
}

function expectInsideFrame(x: number, y: number, label: string) {
  expect(x, `${label} x >= 0`).toBeGreaterThanOrEqual(-0.5);
  expect(x, `${label} x <= W`).toBeLessThanOrEqual(CR_N300.widthPx + 0.5);
  expect(y, `${label} y >= 0`).toBeGreaterThanOrEqual(-0.5);
  expect(y, `${label} y <= H`).toBeLessThanOrEqual(CR_N300.heightPx + 0.5);
}

describe("cameraViewModel on ultrasound lab", () => {
  it("picks the camera feeding the failed Check by default, else the first camera", () => {
    const beforeChecks = runChecks(ultrasoundLab);
    expect(
      defaultCameraId(ultrasoundLab, beforeChecks, IDS.sceneScanning),
    ).toBe(IDS.camA);

    const after = applyZoomBFix(ultrasoundLab);
    const afterChecks = runChecks(after);
    expect(defaultCameraId(after, afterChecks, IDS.sceneScanning)).toBe(
      after.cameras[0].id,
    );
  });

  it("shows the probe hand ~185 px wide in Camera A before the fix and filling most of Camera B at 12x after it", () => {
    const beforeChecks = runChecks(ultrasoundLab);
    const camABefore = cameraViewModel(
      ultrasoundLab,
      IDS.sceneScanning,
      IDS.camA,
      beforeChecks,
    );
    expect(camABefore.hasFraming).toBe(true);
    expect(camABefore.header?.text).toContain("Camera A");
    expect(camABefore.header?.text).toContain("1x zoom");
    expect(camABefore.header?.text).toBe(
      "Camera A · 1x zoom · pan -3°, tilt -16°",
    );
    // No frame width in the header: the Checks quote widths at each target's own distance.
    expect(camABefore.header?.text).not.toMatch(/ft/);

    const handCropBefore = camABefore.crops.find(
      (c) => c.sourceId === IDS.srcHand,
    )!;
    const handTargetBefore = camABefore.targets.find(
      (t) => t.id === IDS.tgtHand,
    )!;
    expect(handCropBefore).toBeDefined();
    expect(handCropBefore.status).toBe("fail");
    expect(handCropBefore.widthPx).toBe(185);
    expect(handTargetBefore.rect!.w).toBeCloseTo(185, 0);
    expect(handCropBefore.rect.w).toBeCloseTo(185 * 1.1, 0);

    // Camera B has no framing in Scanning before the fix.
    const camBBefore = cameraViewModel(
      ultrasoundLab,
      IDS.sceneScanning,
      IDS.camB,
      beforeChecks,
    );
    expect(camBBefore.hasFraming).toBe(false);
    expect(camBBefore.idleHint).toContain("Briefing");

    // Apply "Zoom Camera B on the hand".
    const after = applyZoomBFix(ultrasoundLab);
    const afterChecks = runChecks(after);
    const camBAfter = cameraViewModel(
      after,
      IDS.sceneScanning,
      IDS.camB,
      afterChecks,
    );
    expect(camBAfter.hasFraming).toBe(true);
    expect(camBAfter.header?.zoom).toBe(12);
    expect(camBAfter.header?.text).toContain("Camera B");
    expect(camBAfter.header?.text).toContain("12x zoom, close-up");
    // The close-up still shows the bed's top surface and names it, and the crop label is the biggest text.
    const bed = camBAfter.targets.find((t) => t.id === IDS.tgtBed)!;
    expect(bed.topPolygon!.length).toBeGreaterThanOrEqual(3);
    const bedLabel = camBAfter.labels.find(
      (l) => l.id === `lbl-tgt-${IDS.tgtBed}`,
    )!;
    expect(bedLabel).toBeDefined();
    const handLabel = camBAfter.labels.find(
      (l) => l.id === `lbl-crop-${IDS.srcHand}`,
    )!;
    expect(handLabel.text).toMatch(/^Probe hand · \d+ px$/);
    expect(handLabel.fontSize).toBeGreaterThan(bedLabel.fontSize);
    expect(handLabel.status).toBe("pass");

    const handCropAfter = camBAfter.crops.find(
      (c) => c.sourceId === IDS.srcHand,
    )!;
    expect(handCropAfter).toBeDefined();
    expect(handCropAfter.status).toBe("pass");
    expect(handCropAfter.widthPx).toBeGreaterThan(2000);
    expect(handCropAfter.rect.w).toBeGreaterThan(CR_N300.widthPx * 0.55);
    expect(handCropAfter.rect.h).toBeGreaterThan(CR_N300.heightPx * 0.75);

    // Camera A no longer feeds the probe hand crop after the fix.
    const camAAfter = cameraViewModel(
      after,
      IDS.sceneScanning,
      IDS.camA,
      afterChecks,
    );
    expect(camAAfter.crops.some((c) => c.sourceId === IDS.srcHand)).toBe(false);
  });

  it("projects the corridor door inside Camera A frame and outside the Room View crop", () => {
    const checks = runChecks(ultrasoundLab);
    const m = cameraViewModel(
      ultrasoundLab,
      IDS.sceneScanning,
      IDS.camA,
      checks,
    );
    const door = m.keepOut.find((k) => k.id === IDS.koDoor)!;
    const roomCrop = m.crops.find((c) => c.sourceId === IDS.srcRoom)!;

    expect(door).toBeDefined();
    expect(door.polygon.length).toBeGreaterThanOrEqual(3);
    for (const p of door.polygon) expectInsideFrame(p.x, p.y, "door");

    expect(roomCrop).toBeDefined();
    expect(roomCrop.status).toBe("pass");
    // The door is at x 20 to 23.4 ft, right of the room View on the plan, so it is right of the crop in the picture too.
    expect(overlaps(door.bounds, roomCrop.rect)).toBe(false);
    expect(door.bounds.x).toBeGreaterThan(roomCrop.rect.x + roomCrop.rect.w);
    expect(door.bounds.x + door.bounds.w / 2).toBeGreaterThan(
      CR_N300.widthPx / 2,
    );
  });

  it("puts the trainer and the console on the right of Camera A, as on the plan, with their labels apart", () => {
    const m = cameraViewModel(
      ultrasoundLab,
      IDS.sceneScanning,
      IDS.camA,
      runChecks(ultrasoundLab),
    );
    const trainer = m.targets.find((t) => t.id === IDS.tgtTrainer)!;
    const consoleBox = m.targets.find((t) => t.id === IDS.tgtConsole)!;
    const board = m.crops.find((c) => c.sourceId === IDS.srcBoard)!;
    expect(trainer.bounds.x).toBeGreaterThan(board.rect.x + board.rect.w / 2);
    expect(consoleBox.bounds.x).toBeGreaterThan(
      board.rect.x + board.rect.w / 2,
    );
    const tl = m.labels.find((l) => l.id === `lbl-tgt-${IDS.tgtTrainer}`);
    const cl = m.labels.find((l) => l.id === `lbl-tgt-${IDS.tgtConsole}`);
    expect(tl).toBeDefined();
    expect(cl).toBeDefined();
    // Each label sits clear of the other's box.
    expect(overlaps(tl!.box, consoleBox.bounds)).toBe(false);
    expect(overlaps(cl!.box, trainer.bounds)).toBe(false);
  });

  it("does not draw a target or Keep-out area that sits behind the camera", () => {
    const d = structuredClone(ultrasoundLab);
    d.room.targets.push({
      id: "tgt-behind",
      label: "Rear cabinet",
      kind: "object",
      xFt: 13,
      yFt: 25,
      zFt: 9,
      widthIn: 30,
      heightIn: 24,
    });
    d.room.keepOut.push({
      id: "ko-behind",
      label: "Behind zone",
      xFt: 10,
      yFt: 24,
      widthFt: 4,
      depthFt: 2,
      heightFt: 7,
    });
    const m = cameraViewModel(d, IDS.sceneScanning, IDS.camA, runChecks(d));
    expect(m.targets.some((t) => t.id === "tgt-behind")).toBe(false);
    expect(m.keepOut.some((k) => k.id === "ko-behind")).toBe(false);
    expect(
      m.labels.some(
        (l) =>
          l.text.includes("Rear cabinet") || l.text.includes("Behind zone"),
      ),
    ).toBe(false);
  });
});

describe("CameraView across all three ready Designs", () => {
  it.each(["hands-on-training", "classroom", "design-review"] as const)(
    "computes and renders every Mode and camera cleanly for %s without throwing, clipping outside frame, or overlapping labels",
    (template) => {
      const design = fixtureFor(template);
      const checks = runChecks(design);

      // Frame sizes as drawn in the builder at 1280 by 720 and 1920 by 1080, and the default.
      for (const fit of [
        undefined,
        { width: 736, height: 400 },
        { width: 1296, height: 720 },
      ])
        for (const mode of design.modes) {
          for (const cam of design.cameras) {
            const m = cameraViewModel(design, mode.sceneId, cam.id, checks, {
              fit,
            });
            const html = renderToString(
              <CameraView
                design={design}
                sceneId={mode.sceneId}
                cameraId={cam.id}
                checks={checks}
              />,
            );
            expect(html).toContain(
              "Simulated camera · Estimated framing",
            );
            expect(html).toContain(cam.label);

            for (const seg of m.wireframe) {
              expectInsideFrame(
                seg.x1,
                seg.y1,
                `${template}/${mode.id}/${cam.id} wire start`,
              );
              expectInsideFrame(
                seg.x2,
                seg.y2,
                `${template}/${mode.id}/${cam.id} wire end`,
              );
            }
            for (const k of m.keepOut) {
              for (const p of k.polygon)
                expectInsideFrame(
                  p.x,
                  p.y,
                  `${template}/${mode.id}/${cam.id} ko ${k.id}`,
                );
            }
            for (let i = 0; i < m.labels.length; i++) {
              const a = m.labels[i].box;
              expectInsideFrame(
                a.x,
                a.y,
                `${template}/${mode.id}/${cam.id} lbl ${m.labels[i].id} tl`,
              );
              expectInsideFrame(
                a.x + a.w,
                a.y + a.h,
                `${template}/${mode.id}/${cam.id} lbl ${m.labels[i].id} br`,
              );
              for (let j = i + 1; j < m.labels.length; j++) {
                expect(
                  overlaps(a, m.labels[j].box),
                  `${template}/${mode.id}/${cam.id}: ${m.labels[i].id} overlaps ${m.labels[j].id}`,
                ).toBe(false);
              }
            }
          }
        }
    },
  );
});

// Check results recorded before the camera axes were un-mirrored (Nov 2026). A mirror changes no
// size or overlap, so every Check must still give the same result for the three ready Designs.
const CHECKS_BEFORE_AXIS_FIX: Record<string, string[]> = {
  "hands-on-training": [
    "references:design-ultrasound-lab:pass",
    "reach:cam-a:pass",
    "reach:cam-b:pass",
    "one-framing:cam-a:pass",
    "one-framing:cam-b:pass",
    "crop-sharpness:src-trainer:pass",
    "crop-sharpness:src-whiteboard:pass",
    "crop-sharpness:src-probe-hand:fail",
    "crop-sharpness:src-room:pass",
    "legibility:src-whiteboard:warn",
    "keep-out:src-trainer:pass",
    "keep-out:src-whiteboard:pass",
    "keep-out:src-probe-hand:pass",
    "keep-out:src-room:pass",
  ],
  classroom: [
    "references:design-classroom:pass",
    "reach:cam-a:pass",
    "reach:cam-b:pass",
    "reach:cam-bench:pass",
    "one-framing:cam-a:pass",
    "one-framing:cam-b:pass",
    "one-framing:cam-bench:pass",
    "crop-sharpness:src-lecturer:pass",
    "crop-sharpness:src-blackboard:pass",
    "crop-sharpness:src-bench-hands:pass",
    "crop-sharpness:src-ph-meter:pass",
    "crop-sharpness:src-bench:pass",
    "legibility:src-blackboard:pass",
    "keep-out:src-lecturer:pass",
    "keep-out:src-blackboard:pass",
    "keep-out:src-bench-hands:pass",
    "keep-out:src-ph-meter:pass",
    "keep-out:src-bench:pass",
  ],
  "design-review": [
    "references:design-design-review:pass",
    "reach:cam-a:pass",
    "reach:cam-b:pass",
    "reach:cam-c:pass",
    "one-framing:cam-a:pass",
    "one-framing:cam-b:pass",
    "one-framing:cam-c:pass",
    "crop-sharpness:src-mockup:pass",
    "crop-sharpness:src-test-charts:pass",
    "crop-sharpness:src-seal:pass",
    "crop-sharpness:src-connector:pass",
    "legibility:src-test-charts:pass",
    "keep-out:src-mockup:pass",
    "keep-out:src-test-charts:pass",
    "keep-out:src-seal:pass",
    "keep-out:src-connector:pass",
  ],
};

describe("Check results after the left-right fix", () => {
  it.each(["hands-on-training", "classroom", "design-review"] as const)(
    "are unchanged for %s",
    (template) => {
      const got = runChecks(fixtureFor(template)).map(
        (c) => `${c.checkId}:${c.subjectId}:${c.status}`,
      );
      expect(got).toEqual(CHECKS_BEFORE_AXIS_FIX[template]);
    },
  );
});
