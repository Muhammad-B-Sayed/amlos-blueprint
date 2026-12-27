// The demo tour video of the 3D room (room.html) and the real app (index.html: the start screen,
// the chat with the assistant, the builder's 3D room tab), with title cards, recorded frame by frame.
//
// Usage, from the repo root, with a dev server already running:
//   (setsid npx vite --port 5364 --strictPort --host 127.0.0.1 >/tmp/vite5364.log 2>&1 &)
//   node tools/e2e/room3d-tour.mjs --base http://127.0.0.1:5364 --out /tmp/tour
//   node tools/e2e/room3d-tour.mjs --only lab-walk            # one segment (comma list for more)
//   node tools/e2e/room3d-tour.mjs --list                     # print the segments and stop
//   node tools/e2e/room3d-tour.mjs --tour demo --out DIR      # the full demo (DEMO below), DIR/demo.mp4
// Options: --tour tour | demo (which list, default tour), --fps 60 (or 30), --try SEGMENT=EXAMPLE (record a segment in another example, to
//   rehearse it before its own example exists), --keep (keep the per-segment clips),
//   --software (no GPU). CHROMIUM env picks the browser binary.
// Writes OUT/tour.mp4 (H.264, yuv420p, CRF 16, silent) and OUT/sheet.jpg (twelve evenly spaced
// frames, then one frame of each card).
//
// How it captures: an init script replaces requestAnimationFrame and performance.now before the app
// loads. Between segments the page runs on real time (to load an example and settle). While a
// segment records, time stands still and moves only when the script says: each frame advances the
// page clock by exactly 1/fps s, runs one round of animation-frame callbacks (the room's render loop,
// camera-controls, flyTo, the photo cross-fade all take their dt from that), then takes a screenshot.
// Screenshots are piped into ffmpeg, one lossless clip per segment, and the clips are joined with
// cross-fades on each side of a card and hard cuts between two shots.
// setTimeout and setInterval are on the same clock (the assistant's "thinking" pause, messages
// arriving, three.js loader callbacks): while a segment records they fire when the page clock passes
// their due time, and between segments they are handed back to real timers.
// Not on this clock: CSS transitions and animations, and Date.now.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { ensureServerReachable, formatBytes, formatDuration, launchWithWebGL, probeVideo, sleep } from './record-lib.mjs';

// ---------------------------------------------------------------------------
// The tour. Edit here.
//
// A card: { type: 'card', id, title, subtitle?, seconds, always? }. A card is skipped when the
// next shot is skipped, unless `always` is set.
//
// A shot: { type: 'shot', id, example, setup, steps, caption? }. `example` is the id in room.html's
// Example list; a shot whose example is not in the list is skipped with a printed line. `setup` runs
// off camera before the first frame: { look: 'model' | 'scan', view: 'overview' | 'walk',
// spot: walk spot id, eyeFt, clean: true, photoPose: { spot: n, lookAt: point }, full: true }. photoPose stands the
// eye where the n-th 360 photo was taken, looking at a point in feet, so a later switch to the photos
// keeps the view. full puts the 3D view in Full screen (the Checks panel hidden); shots without it get
// the panel. A spot that does not exist is skipped with a printed line.
//
// A builder shot: { type: 'shot', id, page: 'builder', steps }. It opens the real app at the start
// screen, fresh storage, ?replay=1 (saved answers, no model, no network), and drives it with the
// builder steps below. The orbit step works there once the 3D room tab is open.
// `caption` draws one plain line in the lower left for the whole shot (captionAt moves it, see below).
// Builder shots keep one browser tab for the app, apart from the room.html shots, so a later builder
// shot can pick up where an earlier one stopped:
//   continue: true       no set-up at all, the app stays as the last builder shot left it.
//   route: '#/builder'   open that screen with the saved Design kept (storage not cleared).
// A split shot: { type: 'shot', id, page: 'split', steps } opens room control (left) and the trainee's
// screen (right) side by side in one page, off camera, from the Design the app tab saved. The two
// frames run on real time (the clock hook skips iframes). A target with frame: 'room' | 'viewer' looks
// inside that frame.
//
// Steps run one after another on camera. Each has `seconds` (the length on screen):
//   { orbit: deg, tilt?: [fromDeg, toDeg], zoom?: [fromFactor, toFactor], seconds }
//        Overview: turn around the room. Positive deg makes the room turn clockwise seen from above.
//        tilt is the angle down from straight overhead; zoom scales the distance (1 = as it opened).
//   { turn: deg, seconds }          Walk or 360 photos: turn the head. Positive turns left.
//   { hold: seconds }               nothing moves.
//   { ui: {...}, seconds }          window.__room3d.setUi(patch), then let it animate.
//   { spot: id, seconds }           Walk: step to a named spot (the walk layer's own move).
//   { clickSpot: id, seconds }      Walk: click that spot's button in "Where to stand"; the eye walks
//        there and turns to the spot's subject.
//   { clickFloor: [fx, fy], seconds }   Walk: glide the pointer to the floor at fractions of the
//        room's width and depth, click to step there (keeps the heading, so check what it faces).
//   { clickLook: 0 | 1, seconds }   click the first or second Look button (Model, "360 photos").
//   { pressLook: 0 | 1 }            last step of a shot with noStill: the pointer presses that Look button and
//        the shot ends there. The button is let go after the last frame, so the look changes off camera.
//   { photo: n, seconds }           360 photos: go to the n-th photo spot (0 is the first).
//   { dragCamera: [dxFt, dyFt], camera?: id, seconds }   Overview: click a camera (the first one
//        if no id) to select it, then drag it across the floor with the pointer.
//   { fixFirst: true, seconds }     click the first fix button in the Checks strip, if one is failing.
// Builder steps. A target is { role, name, exact? } (a button, radio or tab by role and visible name),
// { placeholder } or { text, exact? }, with within: 'chat' | 'pane' to look only in the conversation or
// the build pane, and at: [fx, fy] for where in its box the pointer lands (default the middle). The
// pointer stays on screen between these steps. A target that is not on screen stops the run.
//   { click: target, seconds }      glide to it, click, hold the rest of `seconds`.
//   { point: target, seconds }      glide to it and rest there.
//   { typeText: 'words', into: target, cps?: 18, submit?: true }   click the box if it has no focus,
//        type one character at a time at cps characters a second, then Enter.
//   { waitFor: target, max?: 8 }    keep recording frames until it shows (at most max s of video).
//   { waitRoom: true, max?: 6 }     keep recording until the 3D room is mounted and its camera still.
//   { scrollTo: target, align?: 'top' | 'center', seconds }   scroll the target's scrolling box so the
//        target sits near the top (or the middle), eased over `seconds`.
//   { caption: 'text' | null, at? }  change the caption line from here on (no frames of its own). It
//        fades in over a fifth of a second. at: 'bottom-left' (default), 'top-left', 'bottom-center',
//        'top-center', 'bottom-right', 'top-right'. A shot's own `captionAt` sets the start position.
// `within` may also be { role, name } (for example the Template dialog). optional: true on a click
// skips it when the target is not on screen.
// After the last step the shot holds still for STILL_FRAMES frames before the cut (not with noStill: true).
// A shot with fadeIn: true is joined to the shot before it with a cross-fade instead of a hard cut.
// setup.thenLook: the look to switch to after the eye is placed (the 360 photo is loaded before recording).
// ---------------------------------------------------------------------------
export const TOUR = [
  { type: 'card', id: 'intro', always: true, title: 'AMLOS Blueprint', subtitle: 'Plan camera positions in a 3D copy of the room', seconds: 2.2 },

  { type: 'card', id: 'lab-card', title: 'Sample ultrasound lab', subtitle: 'Built from a typed description', seconds: 2 },
  {
    // The real app: the start screen, the two questions in the chat, the built Design's 3D room tab
    // turning, then the fix pressed in the chat.
    type: 'shot',
    id: 'lab-builder',
    page: 'builder',
    steps: [
      { hold: 0.2 },
      { click: { role: 'radio', name: /Hands-on training/, at: [0.3, 0.3] }, seconds: 1.0 },
      { hold: 1.0 }, // read the first line of the description
      { click: { role: 'button', name: 'Design it', exact: true }, seconds: 0.9 },
      { waitFor: { text: /practice model, or a real person/ } },
      { hold: 0.4 },
      { typeText: 'A practice model only.', into: { placeholder: 'Type your answer' }, cps: 24 },
      { waitFor: { text: /arrange their own screen, or only watch/ } },
      { hold: 0.4 },
      { typeText: 'They can arrange their own screen.', into: { placeholder: 'Type your answer' }, cps: 24 },
      { waitFor: { text: '185 of 960 px', exact: true, within: 'chat' } },
      { hold: 0.4 },
      { click: { role: 'tab', name: '3D room', within: 'pane' }, seconds: 0.9 },
      { waitRoom: true },
      // The camera view inset covers half of this small pane: close it, so the turning room is in the clear.
      { click: { role: 'button', name: 'Close camera view inset', within: 'pane' }, seconds: 0.8 },
      { orbit: 60, seconds: 5 },
      { click: { role: 'button', name: /^Zoom Camera B on the hand/, within: 'chat', at: [0.3, 0.4] }, seconds: 0.9 },
      { waitFor: { text: /^No Check fails/, within: 'pane' } },
      { hold: 1.4 },
    ],
  },
  {
    type: 'shot',
    id: 'lab-walk',
    example: 'ultrasound-lab',
    setup: { look: 'model', view: 'walk', spot: 'door:ko-door', full: true },
    steps: [{ ui: { show: { clean: true, views: 'selected', hiddenCameraIds: [] } }, seconds: 0.4 }, { turn: 24, seconds: 1.6 }, { clickSpot: 'room:back', seconds: 3.2 }],
  },

  { type: 'card', id: 'hall-card', title: 'Convocation Hall', kicker: 'University of Toronto', subtitle: 'A 1,725-seat hall modeled from published plans', seconds: 2.9 },
  {
    type: 'shot',
    id: 'hall-overview',
    example: 'convocation-hall',
    setup: { look: 'model', view: 'overview' },
    steps: [{ orbit: 70, tilt: [12, 52], zoom: [1.05, 0.72], seconds: 6.6 }],
  },
  {
    type: 'shot',
    id: 'hall-balcony',
    example: 'convocation-hall',
    setup: { look: 'model', view: 'walk', spot: 'balcony:first', full: true },
    steps: [{ turn: 22, seconds: 2.6 }],
  },

  { type: 'card', id: 'chamber-card', title: 'Leipzig council chamber', subtitle: 'A drawn model and 360 photos of the same room', seconds: 2.6 },
  {
    type: 'shot',
    id: 'chamber-overview',
    example: 'council-chamber',
    setup: { look: 'model', view: 'overview' },
    steps: [{ orbit: 50, seconds: 4.4 }],
  },
  {
    // Drawn first person, standing exactly where the first 360 photo was taken. The shot ends with the
    // pointer pressing "360 photos"; the next shot starts in the real room from the same pose, and the
    // two are joined with a cross-fade, so the drawn room dissolves into the real one.
    type: 'shot',
    id: 'chamber-drawn',
    example: 'council-chamber',
    setup: { look: 'model', view: 'walk', photoPose: { spot: 0, lookAt: { xFt: 55, yFt: 34, zFt: 4.4 } }, full: true },
    noStill: true,
    steps: [{ hold: 0.6 }, { turn: 22, seconds: 1.7 }, { turn: -22, seconds: 1.5 }, { pressLook: 1 }],
  },
  {
    type: 'shot',
    id: 'chamber-real',
    example: 'council-chamber',
    fadeIn: true,
    setup: { look: 'model', view: 'walk', photoPose: { spot: 0, lookAt: { xFt: 55, yFt: 34, zFt: 4.4 } }, thenLook: 'scan', full: true },
    steps: [
      { hold: 1.7 },
      // Plan headings, in degrees from east toward south: the shot starts at 53 (south-east). A jump keeps
      // the heading, so the turn ends on a heading that also looks good from the next spot.
      { turn: 53, seconds: 2.6 }, // to east: the east fireplace and both screens
      { photo: 2, seconds: 1.8 }, // window wall, east end
      { turn: 125, seconds: 3.8 }, // left through north (the door) toward the north-west
    ],
  },
  {
    type: 'shot',
    id: 'chamber-edit',
    example: 'council-chamber',
    setup: { look: 'model', view: 'overview' },
    steps: [{ hold: 0.4 }, { dragCamera: [-12, 0], camera: 'cam-b', seconds: 5 }, { hold: 0.8 }, { fixFirst: true, seconds: 2.2 }, { hold: 3 }],
  },

  // No end card: the video ends on the passing Checks and fades to black.
];

// ---------------------------------------------------------------------------
// The full demo (--tour demo): the whole story in the real app, then the 3D rooms. About 2:28.
// Builder shots after the first one go on in the same app tab (continue / route), so record them in
// order: --only demo-lab-start,demo-lab-walk,demo-lab-approve works, --only demo-lab-approve alone does not.
// ---------------------------------------------------------------------------
const CHAT_BOX = { placeholder: /^(Type your answer|Describe a change)$/, within: 'chat' };
// Caption spots picked from real frames. Questions: centred above "Question 1 of 2" and its box.
const CAP_ABOVE_BOX = 'left:50%;bottom:200px;transform:translateX(-50%);';
// The builder: lower left of the build pane, above the "Changed just now" row.
const CAP_BUILDER = 'left:32px;bottom:50px;';
// room.html: lower left, above the "3D estimate, not a Check" label and the 360 photos' credit line.
const CAP_ROOM = 'left:32px;bottom:76px;';

export const DEMO = [
  { type: 'card', id: 'demo-intro', always: true, title: 'AMLOS Blueprint', kicker: "Canon challenge  /  Brampton AI Innovator Hackathon", subtitle: "Each room needs a custom camera app.\nCould AI help design it in weeks instead of months?", seconds: 5.6 },
  { type: 'card', id: 'demo-lab-card', title: 'Ultrasound training lab', kicker: 'Proof of concept  /  Simulated SDK and saved AI replies', subtitle: 'Can trainees watching remotely see how the trainer holds the probe?', seconds: 4.4 },
  {
    type: 'shot',
    id: 'demo-lab-start',
    page: 'builder',
    caption: 'Describe the room and what people need to see',
    steps: [
      { hold: 0.3 },
      { click: { role: 'radio', name: /Hands-on training/, at: [0.3, 0.3] }, seconds: 1.0 },
      { hold: 1.4 },
      { click: { role: 'button', name: 'Design it', exact: true }, seconds: 0.9 },
      // Off before the conversation opens: bottom left would sit on the answer box.
      { caption: null },
      { waitFor: { text: /practice model, or a real person/ } },
      { caption: 'The AI asks two questions, then drafts a plan', at: CAP_ABOVE_BOX },
      { hold: 0.5 },
      { typeText: 'A practice model only.', into: { placeholder: 'Type your answer' }, cps: 24 },
      { waitFor: { text: /arrange their own screen, or only watch/ } },
      { hold: 0.4 },
      { typeText: 'They can arrange their own screen.', into: { placeholder: 'Type your answer' }, cps: 24 },
      { waitFor: { text: '185 of 960 px', exact: true, within: 'chat' } },
      { caption: "Code checks what each camera can capture", at: CAP_BUILDER },
      { hold: 0.5 },
      { point: { text: '185 of 960 px', exact: true, within: 'chat' }, seconds: 2.4 },
      { caption: 'The hand fills only 185 pixels. This view needs 960.' },
      { hold: 2.7 },
      { click: { role: 'button', name: /^Zoom Camera B on the hand/, within: 'chat', at: [0.3, 0.4] }, seconds: 0.9 },
      { waitFor: { text: /^No Check fails/, within: 'pane' } },
      { caption: 'Zooming Camera B gives us 2,190 pixels.' },
      { hold: 2.6 },
      { caption: 'I added a 3D preview after the hackathon' },
      { click: { role: 'tab', name: '3D room', within: 'pane' }, seconds: 0.9 },
      { waitRoom: true },
      { click: { role: 'button', name: 'Close camera view inset', within: 'pane' }, seconds: 0.8, optional: true },
      { orbit: 75, seconds: 5.5 },
    ],
  },
  {
    type: 'shot',
    id: 'demo-lab-walk',
    example: 'ultrasound-lab',
    caption: 'Walk through it',
    setup: { look: 'model', view: 'walk', spot: 'door:ko-door', full: true },
    steps: [{ ui: { show: { clean: true, views: 'selected', hiddenCameraIds: [] } }, seconds: 0.4 }, { turn: 24, seconds: 1.6 }, { clickSpot: 'room:back', seconds: 3.2 }],
  },
  {
    type: 'shot',
    id: 'demo-lab-approve',
    page: 'builder',
    continue: true,
    caption: 'Scanning a volunteer needs a privacy review',
    captionAt: CAP_BUILDER,
    steps: [
      { hold: 0.3 },
      { typeText: 'can we scan a volunteer in the session?', into: CHAT_BOX, cps: 26 },
      { waitFor: { text: /Scanning a person needs your privacy officer first/, within: 'chat' } },
      { hold: 3.6 },
      { caption: 'A reviewer checks the plan and signs off', at: 'bottom-left' },
      { click: { role: 'button', name: 'Send for approval', exact: true }, seconds: 1.0 },
      { waitFor: { role: 'heading', name: 'What this Design uses' } },
      { hold: 1.4 },
      { scrollTo: { role: 'heading', name: 'What will be set up' }, seconds: 1.6 },
      { hold: 1.6 },
      { scrollTo: { role: 'heading', name: 'Who sees what' }, seconds: 1.4 },
      { hold: 1.0 },
      { typeText: 'Dana Whitlock', into: { role: 'textbox', name: 'Your name' }, cps: 18, submit: false },
      { click: { role: 'button', name: /^Approve version/ }, seconds: 0.9 },
      { waitFor: { text: /^Approved by/ } },
      { hold: 3.4 },
    ],
  },
  {
    type: 'shot',
    id: 'demo-apps',
    page: 'split',
    caption: "The trainer switches modes.\nEach trainee's screen follows.",
    // Room control's empty lower half, clear of both apps' tiles and of its "Approved version" line.
    captionAt: 'left:28px;top:560px;max-width:680px;',
    steps: [
      { hold: 2.6 },
      { click: { role: 'button', name: /^Briefing/, frame: 'room', within: { role: 'group', name: 'Mode' } }, seconds: 1.0 },
      { hold: 5.0 },
    ],
  },

  { type: 'card', id: 'demo-rooms-card', title: 'Other rooms', kicker: 'Camera planning', subtitle: 'Classrooms, design reviews and a 1,725-seat hall', seconds: 3.1 },
  {
    type: 'shot',
    id: 'demo-classroom',
    page: 'builder',
    route: '#/builder',
    captionAt: CAP_BUILDER,
    steps: [
      { hold: 0.3 },
      { click: { role: 'button', name: 'Template', exact: true, within: 'pane' }, seconds: 0.9 },
      { click: { role: 'button', name: /^Classroom/, within: { role: 'dialog', name: 'Template' } }, seconds: 1.0 },
      { caption: 'Classroom' },
      { click: { role: 'tab', name: '3D room', within: 'pane' }, seconds: 0.8, optional: true },
      { waitRoom: true },
      { click: { role: 'button', name: 'Close camera view inset', within: 'pane' }, seconds: 0.7, optional: true },
      { orbit: 65, zoom: [1, 0.82], seconds: 4.5 },
    ],
  },
  {
    type: 'shot',
    id: 'demo-design-review',
    page: 'builder',
    continue: true,
    captionAt: CAP_BUILDER,
    steps: [
      { hold: 0.2 },
      { click: { role: 'button', name: 'Template', exact: true, within: 'pane' }, seconds: 0.9 },
      { click: { role: 'button', name: /^Design review/, within: { role: 'dialog', name: 'Template' } }, seconds: 1.0 },
      { caption: 'Design review room' },
      { click: { role: 'tab', name: '3D room', within: 'pane' }, seconds: 0.8, optional: true },
      { waitRoom: true },
      { click: { role: 'button', name: 'Close camera view inset', within: 'pane' }, seconds: 0.7, optional: true },
      { orbit: 65, zoom: [1, 0.82], seconds: 4.5 },
    ],
  },

  { type: 'card', id: 'demo-hall-card', title: 'Convocation Hall', kicker: 'University of Toronto', subtitle: 'A 1,725-seat hall modeled from published plans', seconds: 2.9 },
  {
    type: 'shot',
    id: 'demo-hall-overview',
    example: 'convocation-hall',
    setup: { clean: true, look: 'model', view: 'overview' },
    steps: [{ orbit: 70, tilt: [12, 52], zoom: [1.05, 0.72], seconds: 6.6 }],
  },
  {
    type: 'shot',
    id: 'demo-hall-balcony',
    example: 'convocation-hall',
    setup: { clean: true, look: 'model', view: 'walk', spot: 'balcony:first', full: true },
    steps: [{ turn: -16, seconds: 2.6 }],
  },
  {
    type: 'shot',
    id: 'demo-hall-panorama',
    example: 'convocation-hall',
    setup: { look: 'model', view: 'walk', thenLook: 'scan', full: true },
    caption: 'AI reconstruction based on public photos',
    steps: [
      { hold: 0.55 }, { turn: 21, seconds: 2.35 },
      { photo: 1, seconds: 0.85 }, { turn: -22, seconds: 2.3 }, { hold: 0.35 },
    ],
  },
  {
    type: 'shot',
    id: 'demo-hall-fix',
    example: 'convocation-hall',
    caption: 'The plan flags a close-up that needs more zoom',
    setup: { look: 'model', view: 'overview' },
    steps: [{ hold: 1.6 }, { fixFirst: true, seconds: 2.2 }, { hold: 2.6 }],
  },

  { type: 'card', id: 'demo-chamber-card', title: 'Leipzig council chamber', subtitle: 'A drawn model and 360 photos of the same room', seconds: 2.6 },
  {
    type: 'shot',
    id: 'demo-chamber-overview',
    example: 'council-chamber',
    caption: 'A drawn model of a real room',
    setup: { look: 'model', view: 'overview' },
    steps: [{ orbit: 50, seconds: 4.4 }],
  },
  {
    type: 'shot',
    id: 'demo-chamber-drawn',
    example: 'council-chamber',
    caption: 'A drawn model of a real room',
    captionCarry: true, // the same caption as the shot before: already up on the first frame
    setup: { clean: true, look: 'model', view: 'walk', photoPose: { spot: 0, lookAt: { xFt: 55, yFt: 34, zFt: 4.4 } }, full: true },
    noStill: true,
    steps: [{ hold: 0.6 }, { turn: 22, seconds: 1.7 }, { turn: -22, seconds: 1.5 }, { pressLook: 1 }],
  },
  {
    type: 'shot',
    id: 'demo-chamber-real',
    example: 'council-chamber',
    fadeIn: true,
    setup: { clean: true, look: 'model', view: 'walk', photoPose: { spot: 0, lookAt: { xFt: 55, yFt: 34, zFt: 4.4 } }, thenLook: 'scan', full: true },
    steps: [
      // The caption comes up after the dissolve, so the two captions never overlap.
      { hold: 0.5 },
      { caption: 'The same spot in real 360 photos' },
      { hold: 1.2 },
      { turn: 53, seconds: 2.6 },
      { photo: 2, seconds: 1.8 },
      { turn: 125, seconds: 3.8 },
    ],
  },
  {
    type: 'shot',
    id: 'demo-chamber-edit',
    example: 'council-chamber',
    caption: 'Move a camera and the plan is checked again',
    setup: { look: 'model', view: 'overview' },
    steps: [{ hold: 0.4 }, { dragCamera: [-12, 0], camera: 'cam-b', seconds: 5 }, { hold: 0.8 }, { fixFirst: true, seconds: 2.2 }, { hold: 3 }],
  },
  // No end card: the video ends on the passing Checks and fades to black.
];

// Every demo shot draws its captions in the demo style, per frame; room.html shots above its labels.
for (const it of DEMO) {
  if (it.type !== 'shot') continue;
  it.demo = true;
  if (!it.page && it.captionAt === undefined) it.captionAt = CAP_ROOM;
}

const LISTS = { tour: TOUR, demo: DEMO };

const STILL_FRAMES = 10; // stillness at the end of every shot, before the cut
const FADE_S = 0.4; // cross-fade between a card and the footage
const END_FADE_S = 0.6; // the fade to black at the very end
const TITLE_EASE_S = 0.4; // the card title easing in
// The page is laid out at 1440 x 810 and drawn at 4/3 scale, so the frames are 1920 x 1080 and the
// app's text is a third larger than at a plain 1080p layout.
const VIEWPORT = { width: 1440, height: 810 };
const SCALE = 4 / 3;
// Without a clip that names the scale, DevTools hands back frames at the layout size.
const FRAME_CLIP = { x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height, scale: SCALE };
const HOOK_TIMEOUT_MS = 30000;
const SETTLE_TIMEOUT_MS = 30000;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const PLAYWRIGHT_CHROME = chromium.executablePath();

// ---------------------------------------------------------------------------
// In the page: the controlled clock, the drawn pointer and the caption line.
// ---------------------------------------------------------------------------
const PAGE_INIT = () => {
  if (window !== window.top) return;
  const nativeRaf = window.requestAnimationFrame.bind(window);
  const nativeCancel = window.cancelAnimationFrame.bind(window);
  const nativeNow = performance.now.bind(performance);
  let manual = false;
  let offset = 0; // real mode: page time = native time - offset
  let vnow = 0; // manual mode: page time
  const now = () => (manual ? vnow : nativeNow() - offset);
  let nextId = 1;
  const queued = new Map(); // manual mode: id -> callback
  const pending = new Map(); // real mode: id -> { n: native id, cb }
  const viaNative = (id, cb) => {
    const n = nativeRaf(() => {
      pending.delete(id);
      if (manual) queued.set(id, cb);
      else cb(now());
    });
    pending.set(id, { n, cb });
  };
  window.requestAnimationFrame = (cb) => {
    const id = nextId++;
    if (manual) queued.set(id, cb);
    else viaNative(id, cb);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    queued.delete(id);
    const p = pending.get(id);
    if (p) {
      nativeCancel(p.n);
      pending.delete(id);
    }
  };
  performance.now = now;

  // Timers on the same clock. Every timer is kept here with its due time in page time. In real mode
  // each one also holds a native timeout that fires it; in manual mode frame() fires the ones that
  // come due, in due order, timers set from inside a timer included. pause() and resume() move them
  // between the two.
  const nativeSetTimeout = window.setTimeout.bind(window);
  const nativeClearTimeout = window.clearTimeout.bind(window);
  let nextTimer = 1;
  const timers = new Map(); // id -> { cb, args, due, every: ms | null, native: handle | null }
  const arm = (id, t) => {
    t.native = nativeSetTimeout(() => fire(id), Math.max(0, t.due - now()));
  };
  const fire = (id) => {
    const t = timers.get(id);
    if (!t) return;
    t.native = null;
    if (t.every === null) timers.delete(id);
    else {
      t.due += t.every;
      if (!manual) arm(id, t);
    }
    try {
      if (typeof t.cb === 'function') t.cb(...t.args);
    } catch (err) {
      console.error(err);
    }
  };
  const addTimer = (cb, ms, args, repeat) => {
    const id = nextTimer++;
    const delay = Math.max(0, Number(ms) || 0);
    const t = { cb, args, due: now() + delay, every: repeat ? Math.max(1, delay) : null, native: null };
    timers.set(id, t);
    if (!manual) arm(id, t);
    return id;
  };
  const dropTimer = (id) => {
    const t = timers.get(id);
    if (!t) return;
    if (t.native !== null) nativeClearTimeout(t.native);
    timers.delete(id);
  };
  /** Manual mode: fire every timer due by `until`, earliest first, page time standing at each due time. */
  const runTimers = (until) => {
    for (let guard = 0; guard < 2000; guard += 1) {
      let best = null;
      for (const [id, t] of timers) if (t.due <= until && (best === null || t.due < timers.get(best).due)) best = id;
      if (best === null) return;
      vnow = Math.max(vnow, timers.get(best).due);
      fire(best);
    }
  };
  window.setTimeout = (cb, ms, ...args) => addTimer(cb, ms, args, false);
  window.setInterval = (cb, ms, ...args) => addTimer(cb, ms, args, true);
  window.clearTimeout = dropTimer;
  window.clearInterval = dropTimer;

  // The pointer, the click ring and the caption: drawn from values the script gives each frame.
  const ARROW =
    '<svg viewBox="0 0 28 28" width="30" height="30" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M2.5 2.5 L2.5 23.2 L7.8 18.2 L12.2 26.2 L15.2 24.6 L10.8 16.7 L17.8 16.5 Z" ' +
    'fill="#14161a" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  const el = (id, css, html = '') => {
    let e = document.getElementById(id);
    if (!e) {
      e = document.createElement('div');
      e.id = id;
      e.style.cssText = css;
      e.innerHTML = html;
      document.documentElement.appendChild(e);
    }
    return e;
  };
  const cursorEl = () =>
    el('__tour-cursor', 'position:fixed;left:0;top:0;width:30px;height:30px;pointer-events:none;z-index:2147483647;opacity:0;filter:drop-shadow(0 2px 4px rgba(0,0,0,.55));transform-origin:2px 2px;', ARROW);
  const ringEl = () =>
    el('__tour-ring', 'position:fixed;left:0;top:0;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;pointer-events:none;z-index:2147483646;opacity:0;border:2.5px solid rgba(77,136,255,.95);box-shadow:0 0 0 1.5px rgba(255,255,255,.7),0 0 12px rgba(45,107,255,.45);');
  const captionEl = () =>
    el('__tour-caption', 'position:fixed;left:48px;bottom:40px;pointer-events:none;z-index:2147483645;display:none;padding:10px 18px;border-radius:8px;background:rgba(18,19,22,.78);color:#f2f3f5;font:500 26px/1.3 Lato,system-ui,sans-serif;');
  // Positions for the caption line, in layout pixels (the frames are 4/3 larger).
  const CAPTION_AT = {
    'bottom-left': 'left:32px;bottom:28px;',
    'top-left': 'left:32px;top:72px;',
    'bottom-center': 'left:50%;bottom:28px;transform:translateX(-50%);',
    'top-center': 'left:50%;top:72px;transform:translateX(-50%);',
    'bottom-right': 'right:32px;bottom:28px;',
    'top-right': 'right:32px;top:72px;',
  };

  window.__tour = {
    manual: () => manual,
    pause() {
      if (manual) return;
      vnow = now();
      manual = true;
      for (const [id, p] of pending) {
        nativeCancel(p.n);
        queued.set(id, p.cb);
      }
      pending.clear();
      for (const t of timers.values()) {
        if (t.native !== null) nativeClearTimeout(t.native);
        t.native = null;
      }
    },
    resume() {
      if (!manual) return;
      offset = nativeNow() - vnow;
      manual = false;
      const list = [...queued];
      queued.clear();
      for (const [id, cb] of list) viaNative(id, cb);
      for (const [id, t] of timers) arm(id, t);
    },
    /** Manual mode: fire the timers already due, without moving the clock (while waiting on real time). */
    flush() {
      if (manual) runTimers(vnow);
    },
    /** Advance page time by ms: fire the timers that come due, then run one round of animation-frame callbacks. */
    frame(ms) {
      const until = vnow + ms;
      runTimers(until);
      vnow = until;
      const list = [...queued.values()];
      queued.clear();
      for (const cb of list) {
        try {
          cb(vnow);
        } catch (err) {
          console.error(err);
        }
      }
    },
    /** { x, y, opacity, down, ring: { x, y, t } | null } */
    pointer(s) {
      const c = cursorEl();
      c.style.opacity = String(s.opacity);
      c.style.transform = `translate3d(${s.x - 2}px, ${s.y - 2}px, 0) scale(${s.down ? 0.86 : 1})`;
      const r = ringEl();
      if (s.ring && s.ring.t < 1) {
        const k = 1 - Math.pow(1 - s.ring.t, 3);
        r.style.opacity = String(0.95 * (1 - s.ring.t));
        r.style.transform = `translate3d(${s.ring.x}px, ${s.ring.y}px, 0) scale(${0.7 + 2.5 * k})`;
      } else r.style.opacity = '0';
    },
    caption(text) {
      const c = captionEl();
      c.textContent = text ?? '';
      c.style.display = text ? 'block' : 'none';
    },
    /** The demo's caption: { text, at, o } (o is its opacity this frame), or null to hide it. */
    demoCaption(s) {
      let c = document.getElementById('__tour-demo-caption');
      if (!c) {
        c = document.createElement('div');
        c.id = '__tour-demo-caption';
        document.documentElement.appendChild(c);
      }
      if (!s || !s.text) {
        c.style.display = 'none';
        return;
      }
      // A named spot, or a CSS string of its own (left/top/bottom/max-width).
      const at = CAPTION_AT[s.at] ?? (typeof s.at === 'string' && s.at.includes(':') ? s.at : CAPTION_AT['bottom-left']);
      const css =
        'position:fixed;pointer-events:none;z-index:2147483645;max-width:790px;padding:11px 18px 12px;border-radius:9px;' +
        'background:rgba(14,15,18,.91);color:#ffffff;font:700 28px/1.25 Lato,system-ui,sans-serif;letter-spacing:.1px;' +
        'box-shadow:0 6px 24px rgba(0,0,0,.35);white-space:pre-line;' + at;
      if (c.dataset.css !== css) {
        c.style.cssText = css;
        c.dataset.css = css;
      }
      if (c.textContent !== s.text) c.textContent = s.text;
      c.style.display = 'block';
      c.style.opacity = String(s.o);
    },
  };
};

// ---------------------------------------------------------------------------
// Cards: one HTML page in the app's look (src/ui/theme.css: --bg, --text, --dim, Lato).
// ---------------------------------------------------------------------------
function fontFace(weight) {
  const file = path.join(REPO_ROOT, `node_modules/@fontsource/lato/files/lato-latin-${weight}-normal.woff2`);
  if (!existsSync(file)) return '';
  return `@font-face{font-family:'Lato';font-style:normal;font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(file).toString('base64')}) format('woff2');}`;
}

function cardHtml() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
${fontFace(400)}${fontFace(700)}
:root{--bg:#1b1c1e;--text:#f2f3f5;--dim:#d3d6dc;--font:'Lato',system-ui,sans-serif}
*{box-sizing:border-box}
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:var(--bg);color:var(--text);font-family:var(--font)}
.card{position:absolute;left:124px;right:110px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center}
h1{margin:0;font-weight:700;font-size:96px;line-height:1.06;letter-spacing:-2px}
p{margin:28px 0 0;font-weight:400;font-size:40px;line-height:1.31;color:var(--dim);max-width:1040px;white-space:pre-line;text-wrap:balance}
#k{font-size:22px;font-weight:700;letter-spacing:1.1px;color:#a2c2ff;margin-bottom:28px}
#k::before{content:"";display:inline-block;width:38px;height:4px;border-radius:2px;background:#488aff;vertical-align:middle;margin-right:16px}
</style></head><body><div class="card" id="card"><div id="k"></div><h1 id="t"></h1><p id="s"></p></div></body></html>`;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const clamp01 = (t) => Math.max(0, Math.min(1, t));
/** Smooth start and stop: velocity ramps up over the first `a` and down over the last `a`, steady between. */
function easeTrap(t, a = 0.22) {
  t = clamp01(t);
  const v = 1 / (1 - a); // peak velocity, so the area is 1
  if (t < a) return (v * t * t) / (2 * a);
  if (t > 1 - a) {
    const u = 1 - t;
    return 1 - (v * u * u) / (2 * a);
  }
  return v * (t - a / 2);
}
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);

function parseArgs(argv) {
  const opts = { tour: 'tour', base: 'http://127.0.0.1:5364', out: '/tmp/tour', fps: 60, only: null, list: false, keep: false, software: false, tries: new Map() };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const next = () => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value.`);
      i += 1;
      return v;
    };
    if (a === '--tour') opts.tour = next();
    else if (a === '--base') opts.base = next().replace(/\/+$/, '');
    else if (a === '--out') opts.out = path.resolve(next());
    else if (a === '--fps') opts.fps = Number(next());
    else if (a === '--only') opts.only = next().split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--try') {
      const [seg, ex] = next().split('=');
      if (!seg || !ex) throw new Error('--try takes SEGMENT=EXAMPLE, for example sdr-edit=ultrasound-lab.');
      opts.tries.set(seg, ex);
    } else if (a === '--list') opts.list = true;
    else if (a === '--keep') opts.keep = true;
    else if (a === '--software') opts.software = true;
    else if (a === '--help' || a === '-h') {
      console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).slice(0, 12).join('\n'));
      process.exit(0);
    } else throw new Error(`Unknown option ${a}. Try --help.`);
  }
  if (!LISTS[opts.tour]) throw new Error(`--tour takes ${Object.keys(LISTS).join(' or ')}.`);
  if (!(opts.fps >= 10 && opts.fps <= 120)) throw new Error('--fps takes a number from 10 to 120.');
  return opts;
}

function chromiumPath() {
  if (process.env.CHROMIUM) return process.env.CHROMIUM;
  if (existsSync(PLAYWRIGHT_CHROME)) return PLAYWRIGHT_CHROME;
  return '/usr/bin/chromium';
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => (err = (err + d).slice(-4000)));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}: ${err}`))));
  });
}

/** One segment's frames go straight into ffmpeg as PNGs and come out as a lossless clip. */
class ClipWriter {
  constructor(file, fps) {
    this.file = file;
    this.frames = 0;
    this.proc = spawn(
      'ffmpeg',
      ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
        '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv444p', '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0',
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', file],
      { stdio: ['pipe', 'ignore', 'pipe'] },
    );
    this.err = '';
    this.proc.stderr.on('data', (d) => (this.err = (this.err + d).slice(-4000)));
    this.done = new Promise((resolve, reject) => {
      this.proc.on('error', reject);
      this.proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg (clip) exited ${code}: ${this.err}`))));
    });
  }
  async write(buf) {
    this.frames += 1;
    if (!this.proc.stdin.write(buf)) await new Promise((r) => this.proc.stdin.once('drain', r));
  }
  async close() {
    this.proc.stdin.end();
    await this.done;
  }
}

// ---------------------------------------------------------------------------
// The room page
// ---------------------------------------------------------------------------
async function waitForHook(page) {
  await page.waitForFunction(() => !!window.__room3d?.room, null, { timeout: HOOK_TIMEOUT_MS }).catch(() => {
    throw new Error(`room.html shows no window.__room3d with a mounted room after ${HOOK_TIMEOUT_MS / 1000}s.`);
  });
}

/** Real time: two frames, then until the camera has been still for three frames and no tween runs. */
async function settle(page, what) {
  const ok = await page.evaluate(async (ms) => {
    const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
    await frame();
    await frame();
    const end = performance.now() + ms;
    const pose = () => {
      const room = window.__room3d?.room;
      return room ? [...room.camera.matrixWorld.elements, room.camera.fov].map((v) => v.toFixed(5)).join(',') : null;
    };
    const tweening = () => {
      const room = window.__room3d?.room;
      return !room || room.dragging || (room.fov && room.fov.t < 1) || (room.box && room.box.t < 1);
    };
    let last = null;
    let still = 0;
    while (still < 3) {
      if (performance.now() > end) return false;
      await frame();
      const now = pose();
      still = now !== null && now === last && !tweening() ? still + 1 : 0;
      last = now;
    }
    return true;
  }, SETTLE_TIMEOUT_MS);
  if (!ok) throw new Error(`${what}: the room did not settle within ${SETTLE_TIMEOUT_MS / 1000}s.`);
}

/** A page reload destroys the page's context mid-step. */
const isReload = (err) => /Execution context was destroyed|navigation/i.test(err instanceof Error ? err.message : String(err));

async function exampleIds(page) {
  return page.evaluate(() => [...(document.querySelector('.r3-example select')?.options ?? [])].map((o) => o.value));
}

async function openExample(page, id) {
  const changed = await page.evaluate((ex) => {
    const select = document.querySelector('.r3-example select');
    if (select.value === ex) return false;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, ex);
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }, id);
  if (changed) {
    await page.waitForFunction((ex) => document.querySelector('.r3-example select')?.value === ex && !!window.__room3d?.room, id, { timeout: HOOK_TIMEOUT_MS });
  }
}

const onRoomPage = (page) => new URL(page.url()).pathname.endsWith('/room.html');

/**
 * Off camera, real time, for a builder shot: a fresh start screen (storage cleared, ?replay=1, so the
 * assistant answers from saved replies), with the 3D room's code already loaded so its tab opens at once.
 */
async function setUpBuilder(page, shot, base) {
  const onApp = page.url().startsWith(`${base}/?replay=1`) || page.url().startsWith(`${base}/index.html?replay=1`);
  if (onApp) await page.evaluate(() => window.__tour.resume());
  if (shot.continue || shot.route) {
    if (!onApp) throw new Error(`${shot.id}: continues the app, but no earlier builder shot opened it. Record it with the builder shot before it.`);
    if (shot.route) {
      await page.evaluate((r) => {
        if (location.hash !== r) location.hash = r;
      }, shot.route);
      await page.waitForFunction((r) => location.hash === r, shot.route, { timeout: HOOK_TIMEOUT_MS });
    }
    await page.evaluate(() => window.__tour.pointer({ x: -100, y: -100, opacity: 0, down: false, ring: null }));
    await page.mouse.move(VIEWPORT.width - 2, 2);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode().catch(() => {}))));
    await sleep(700);
    return [];
  }
  // An empty page on the app's origin (served by the script), so the app is gone before its storage is
  // cleared and cannot save its state back on the way out.
  if (onApp || page.url() === 'about:blank') await page.goto(`${base}/__blank__`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {
      /* private storage: nothing to clear */
    }
  });
  await page.goto(`${base}/?replay=1#/start`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('radiogroup', { name: 'Room type' }).getByRole('radio').first().waitFor({ state: 'visible', timeout: HOOK_TIMEOUT_MS }).catch(() => {
    throw new Error(`${shot.id}: the start screen's Room type cards did not show within ${HOOK_TIMEOUT_MS / 1000}s.`);
  });
  const notes = [];
  const warm = await page.evaluate(async () => {
    try {
      await import('/src/ui/room3d/Room3D.tsx');
      await import('/src/ui/room3d/lensPreview.ts');
      return null;
    } catch (err) {
      return String(err);
    }
  });
  if (warm) notes.push(`could not load the 3D room's code ahead (${warm}); its tab shows "Loading 3D" first`);
  await page.evaluate(() => window.__tour.pointer({ x: -100, y: -100, opacity: 0, down: false, ring: null }));
  await page.mouse.move(VIEWPORT.width - 2, 2);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode().catch(() => {}))));
  await sleep(400);
  return notes;
}

/** The same-origin page that holds room control (left) and the trainee's screen (right) in two frames. */
function splitHtml(base, leftPx = 760) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Room control and Trainee's screen</title><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:100%;height:100%;overflow:hidden;background:#0c0d0f}
.split{display:grid;grid-template-columns:${leftPx}px 4px 1fr;width:100%;height:100%}
.divider{background:#0c0d0f;border-left:1px solid #303238;border-right:1px solid #303238}
iframe{width:100%;height:100%;border:0;display:block;background:#1b1c1e}
</style></head><body><div class="split">
<iframe id="room-frame" title="Room control" src="${base}/live.html?replay=1#/room"></iframe><div class="divider"></div>
<iframe id="viewer-frame" title="Trainee's screen" src="${base}/live.html?replay=1#/viewer"></iframe>
</div></body></html>`;
}

/** Off camera, real time: open the split page fresh (the Design comes from the app's saved state). */
async function setUpSplit(page, shot, base) {
  await page.goto(`${base}/__split__`, { waitUntil: 'domcontentloaded' });
  const room = page.frameLocator('#room-frame');
  const viewer = page.frameLocator('#viewer-frame');
  await room.getByRole('group', { name: 'Mode' }).getByRole('button').first().waitFor({ state: 'visible', timeout: HOOK_TIMEOUT_MS }).catch(() => {
    throw new Error(`${shot.id}: room control's Mode buttons did not show within ${HOOK_TIMEOUT_MS / 1000}s.`);
  });
  await viewer.getByRole('main').getByRole('img').first().waitFor({ state: 'visible', timeout: HOOK_TIMEOUT_MS }).catch(() => {
    throw new Error(`${shot.id}: the trainee's screen tiles did not show within ${HOOK_TIMEOUT_MS / 1000}s.`);
  });
  for (const f of page.frames()) {
    await f.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((img) => img.decode().catch(() => {}))])).catch(() => {});
  }
  await page.evaluate(() => window.__tour.pointer({ x: -100, y: -100, opacity: 0, down: false, ring: null }));
  await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height - 2);
  await sleep(1500); // the frames' video tiles and fades
  return [];
}

/** Off camera, real time: open the example, set the look, view and spot, wait until it is still. */
async function setUp(page, shot, example, base) {
  if (shot.page === 'builder') return setUpBuilder(page, shot, base);
  if (shot.page === 'split') return setUpSplit(page, shot, base);
  await page.evaluate(() => window.__tour.resume());
  if (!onRoomPage(page)) {
    // The last shot was in the builder.
    await page.goto(`${base}/room.html`, { waitUntil: 'domcontentloaded' });
  }
  await page.evaluate(() => window.__tour.pointer({ x: -100, y: -100, opacity: 0, down: false, ring: null }));
  await page.mouse.move(VIEWPORT.width - 2, 2); // park the real mouse off the stage, so no hover ring shows
  await waitForHook(page);
  await openExample(page, example);
  await waitForHook(page);
  const s = shot.setup ?? {};
  const notes = await page.evaluate((st) => {
    const hook = window.__room3d;
    const out = [];
    // A fresh start: nothing selected, the view reset, full screen only when the shot asks.
    hook.setUi({ selectedId: null, hoverId: null, look: st.look ?? 'model' });
    hook.setUi({ full: !!st.full, show: { ...hook.ui.show, clean: !!st.clean } });
    if (st.view) hook.setUi({ view: st.view });
    if (st.eyeFt) hook.setUi({ eyeFt: st.eyeFt });
    if (st.spot) {
      const walk = hook.room.getLayer('walk');
      const ids = walk?.spots ? walk.spots(hook.model).map((x) => x.id) : hook.model.spots.map((x) => x.id);
      if (ids.includes(st.spot)) {
        if (walk?.goSpotId) walk.goSpotId(st.spot);
        else hook.setUi({ spotId: st.spot });
      } else out.push(`no walk spot ${st.spot} (has: ${ids.join(', ')})`);
    }
    return out;
  }, s);
  // A second pass: the walk layer moves the eye on the frame after the view changes.
  await settle(page, shot.id);
  if (s.full && !(await page.evaluate(() => !!document.querySelector('.r3[data-full]')))) {
    notes.push('setUi({ full: true }) did not turn on Full screen in this build; recorded with the panel');
  }
  if (s.photoPose) {
    // Stand where the n-th 360 photo was taken, looking at a point in the room.
    const ok = await page.evaluate(({ spot, lookAt }) => {
      const room = window.__room3d.room;
      const sp = room.getLayer('pano')?.spots?.()[spot];
      if (!sp) return false;
      void room.flyTo({ eye: sp.eye, target: lookAt, fovDeg: 62, letterbox: null, controls: 'look' }, false);
      return true;
    }, s.photoPose);
    if (!ok) notes.push(`no photo spot ${s.photoPose.spot}`);
    await settle(page, shot.id);
  }
  if (s.thenLook) {
    await page.evaluate((look) => window.__room3d.setUi({ look }), s.thenLook);
    await settle(page, shot.id);
    // Real time: the page clock runs during set-up. Wait until the 360 photo is decoded and on screen.
    const end = Date.now() + 30000;
    await sleep(300);
    while (Date.now() < end && (await page.evaluate(() => !!window.__room3d.room.getLayer('pano')?.busy))) await sleep(100);
    await sleep(1200); // the layer's own fade from the model to the photo
    await settle(page, shot.id);
  }
  if (s.view === 'overview') {
    // Reset view, so a shot always starts from the room's own Overview pose.
    await page.evaluate(() => window.__room3d.setUi({ resetTick: window.__room3d.ui.resetTick + 1 }));
    await settle(page, shot.id);
  }
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode().catch(() => {}))));
  await sleep(600); // textures and lazy pieces that load after the first draw
  await settle(page, shot.id);
  return notes;
}

/** Design feet to page pixels through the 3D view's camera. */
async function toScreen(page, p) {
  return page.evaluate((q) => {
    const room = window.__room3d.room;
    const v = room.camera.position.clone().set(q.xFt, q.zFt ?? 0, q.yFt).project(room.camera);
    const vp = room.viewport();
    const r = room.renderer.domElement.getBoundingClientRect();
    const x = r.left + vp.x + ((v.x + 1) / 2) * vp.w;
    const y = r.top + vp.y + ((1 - v.y) / 2) * vp.h;
    const inside = v.z < 1 && x > r.left + vp.x + 10 && x < r.left + vp.x + vp.w - 10 && y > r.top + vp.y + 10 && y < r.top + vp.y + vp.h - 10;
    return { x, y, inside };
  }, p);
}

// ---------------------------------------------------------------------------
// Recording one shot
// ---------------------------------------------------------------------------
class ShotRecorder {
  constructor(page, cdp, writer, fps) {
    this.page = page;
    this.cdp = cdp;
    this.writer = writer;
    this.fps = fps;
    this.dtMs = 1000 / fps;
    this.ptr = { x: VIEWPORT.width * 0.62, y: VIEWPORT.height * 0.7, opacity: 0, down: false, ring: null };
    this.ringStart = null;
    this.frameNo = 0;
    this.cap = null; // the demo caption: { text, at, frame } (the frame it came up on)
  }

  /** Change the demo caption from the next frame on; it fades in over a fifth of a second. */
  setCaption(text, at) {
    if (!text) {
      if (this.cap) this.capAt = this.cap.at; // the next caption comes up in the same spot unless it names one
      this.cap = null;
      return;
    }
    if (this.cap && this.cap.text === text && this.cap.at === (at ?? this.cap.at)) return;
    this.cap = { text, at: at ?? this.cap?.at ?? this.capAt ?? 'bottom-left', frame: this.frameNo };
    this.capAt = this.cap.at;
  }

  /** One frame: apply this frame's input, advance the clock one frame, draw the pointer, screenshot. */
  async frame(before) {
    if (before) await before();
    const ring = this.ringStart === null ? null : { ...this.ringStart, t: (this.frameNo - this.ringStart.frame) / (0.45 * this.fps) };
    if (ring && ring.t >= 1) this.ringStart = null;
    const cap = this.cap ? { text: this.cap.text, at: this.cap.at, o: easeOut((this.frameNo - this.cap.frame + 1) / (0.2 * this.fps)) } : null;
    await this.page.evaluate(({ ms, ptr, cap }) => {
      window.__tour.frame(ms);
      window.__tour.pointer(ptr);
      window.__tour.demoCaption(cap);
    }, { ms: this.dtMs, ptr: { ...this.ptr, ring }, cap });
    const { data } = await this.cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: FRAME_CLIP });
    await this.writer.write(Buffer.from(data, 'base64'));
    this.frameNo += 1;
  }

  async frames(seconds, each) {
    const n = Math.max(1, Math.round(seconds * this.fps));
    for (let i = 0; i < n; i += 1) await this.frame(each ? () => each((i + 1) / n, i, n) : null);
  }

  /** Pointer: fade in where it is, glide to (x, y) with the real mouse following. */
  async glide(x, y, seconds, { drag = false } = {}) {
    const sx = this.ptr.x;
    const sy = this.ptr.y;
    await this.frames(seconds, async (t) => {
      const k = easeInOut(t);
      this.ptr.x = sx + (x - sx) * k;
      this.ptr.y = sy + (y - sy) * k;
      if (!drag) this.ptr.opacity = Math.max(this.ptr.opacity, clamp01(t * 4));
      await this.page.mouse.move(this.ptr.x, this.ptr.y);
    });
  }

  async click() {
    await this.frame(async () => {
      this.ptr.down = true;
      await this.page.mouse.down();
    });
    await this.frame(async () => {
      this.ptr.down = false;
      await this.page.mouse.up();
      this.ringStart = { x: this.ptr.x, y: this.ptr.y, frame: this.frameNo };
    });
  }

  async fadePointer(seconds) {
    const o = this.ptr.opacity;
    await this.frames(seconds, (t) => {
      this.ptr.opacity = o * (1 - t);
    });
  }

  /** Where the pointer enters from: a little below and right of where it is going. */
  enterNear(x, y) {
    if (this.ptr.opacity > 0.01) return;
    this.ptr.x = Math.min(VIEWPORT.width - 40, x + 260);
    this.ptr.y = Math.min(VIEWPORT.height - 40, y + 180);
  }

  // ---------- steps ----------

  async step(st) {
    const sec = st.seconds ?? st.hold ?? 1;
    if (st.caption !== undefined) {
      this.setCaption(st.caption, st.at);
      return undefined;
    }
    if (st.hold !== undefined) return this.frames(st.hold);
    if (st.scrollTo) return this.scrollTo(st.scrollTo, st.align ?? 'top', sec);
    if (st.orbit !== undefined) return this.orbit(st, sec);
    if (st.turn !== undefined) return this.turn(st.turn, sec);
    if (st.ui) {
      await this.page.evaluate((patch) => window.__room3d.setUi(patch), st.ui);
      return this.frames(sec);
    }
    if (st.spot) {
      const ok = await this.page.evaluate((id) => {
        const walk = window.__room3d.room.getLayer('walk');
        if (!walk?.goSpotId) return false;
        walk.goSpotId(id);
        return true;
      }, st.spot);
      if (!ok) this.note(`spot ${st.spot}: no walk layer`);
      return this.frames(sec);
    }
    if (st.clickSpot) return this.clickSpot(st.clickSpot, sec);
    if (st.clickFloor) return this.clickFloor(st.clickFloor, sec);
    if (st.clickLook !== undefined) return this.clickLook(st.clickLook, sec);
    if (st.pressLook !== undefined) return this.pressLook(st.pressLook);
    if (st.photo !== undefined) return this.photo(st.photo, sec);
    if (st.dragCamera) return this.dragCamera(st, sec);
    if (st.fixFirst) return this.fixFirst(sec);
    if (st.click) {
      if (st.optional && !(await this.target(st.click).isVisible().catch(() => false))) {
        this.note(`no ${this.describe(st.click)} on screen; skipped that click`);
        return undefined;
      }
      return this.clickTarget(st.click, sec);
    }
    if (st.point) return this.pointAt(st.point, sec);
    if (st.typeText !== undefined) return this.typeText(st);
    if (st.waitFor) return this.waitFor(st.waitFor, st.max ?? 8);
    if (st.waitRoom) return this.waitRoom(st.max ?? 6);
    throw new Error(`Unknown step ${JSON.stringify(st)}`);
  }

  note(line) {
    console.log(`    note: ${line}`);
  }

  async orbit(st, sec) {
    const start = await this.page.evaluate(() => {
      const c = window.__room3d.room.controls;
      return { az: c.azimuthAngle, polar: c.polarAngle, dist: c.distance, minD: c.minDistance, maxD: c.maxDistance };
    });
    const rad = (d) => (d * Math.PI) / 180;
    const tilt = st.tilt ? st.tilt.map(rad) : [start.polar, start.polar];
    const zoom = st.zoom ?? [1, 1];
    if (start.dist * Math.max(...zoom) > start.maxD + 0.01) this.note(`zoom ${Math.max(...zoom)} is past the room's farthest Overview distance (${start.maxD} ft); it stops there`);
    await this.frames(sec, async (t) => {
      const k = easeTrap(t);
      await this.page.evaluate(({ az, polar, dist }) => {
        const c = window.__room3d.room.controls;
        c.rotateTo(az, polar, false);
        c.dollyTo(dist, false);
      }, { az: start.az + rad(st.orbit) * k, polar: tilt[0] + (tilt[1] - tilt[0]) * easeInOut(t), dist: start.dist * (zoom[0] + (zoom[1] - zoom[0]) * easeInOut(t)) });
    });
  }

  /** Turn the head in place: the eye stays, the look direction swings about the vertical. */
  async turn(deg, sec) {
    const start = await this.page.evaluate(() => {
      const room = window.__room3d.room;
      const { eye, target } = room.currentPose();
      return { eye, dir: [target.xFt - eye.xFt, target.yFt - eye.yFt, target.zFt - eye.zFt] };
    });
    await this.frames(sec, async (t) => {
      const a = ((deg * Math.PI) / 180) * easeInOut(t);
      await this.page.evaluate(({ eye, dir, a }) => {
        const room = window.__room3d.room;
        const l = Math.hypot(...dir) || 1;
        const [dx, dy, dz] = dir.map((v) => (v / l) * 0.05);
        // Same sense as walk.tsx turnDir: positive turns left.
        const nx = dx * Math.cos(a) - dy * Math.sin(a);
        const ny = dx * Math.sin(a) + dy * Math.cos(a);
        // Design (x, y, z) is three.js (x, z, y).
        room.controls.setLookAt(eye.xFt, eye.zFt, eye.yFt, eye.xFt + nx, eye.zFt + dz, eye.yFt + ny, false);
      }, { eye: start.eye, dir: start.dir, a: -a });
    });
  }

  async clickSpot(id, sec) {
    const label = await this.page.evaluate((sid) => {
      const h = window.__room3d;
      const walk = h.room.getLayer('walk');
      return (walk?.spots ? walk.spots(h.model) : h.model.spots).find((x) => x.id === sid)?.label ?? null;
    }, id);
    const btn = label ? this.page.locator('[aria-label="Where to stand"] button').filter({ hasText: label }).first() : null;
    if (!btn || (await btn.count()) === 0) {
      this.note(`no "Where to stand" button for spot ${id}; holding instead`);
      return this.frames(sec);
    }
    await this.clickBox(await btn.boundingBox(), sec);
  }

  /** Glide to the middle of a box, click, wait out the step, fade the pointer. */
  async clickBox(box, sec, { x = box.x + box.width / 2, y = box.y + box.height / 2 } = {}) {
    this.enterNear(x, y);
    await this.glide(x, y, 0.85);
    await this.frames(0.15);
    await this.click();
    await this.frames(Math.max(0.1, sec - 1.0 - 2 / this.fps - 0.35));
    await this.fadePointer(0.35);
  }

  async clickFloor([fx, fy], sec) {
    const p = await this.page.evaluate(([fx, fy]) => {
      const s = window.__room3d.model.shell;
      return { xFt: s.widthFt * fx, yFt: s.depthFt * fy, zFt: 0 };
    }, [fx, fy]);
    const at = await toScreen(this.page, p);
    if (!at.inside) {
      this.note(`clickFloor [${fx}, ${fy}] is not on screen from here; holding instead`);
      return this.frames(sec);
    }
    this.enterNear(at.x, at.y);
    const glideS = Math.min(1.1, sec * 0.35);
    await this.glide(at.x, at.y, glideS);
    await this.frames(0.25);
    await this.click();
    const rest = sec - glideS - 0.25 - 2 / this.fps - 0.4;
    await this.frames(Math.max(0.2, rest));
    await this.fadePointer(0.4);
  }

  async clickLook(n, sec) {
    const btn = this.page.locator('.r3 [aria-label="Look"] button').nth(n);
    if ((await btn.count()) === 0 || (await btn.isDisabled())) {
      this.note(`Look button ${n + 1} is missing or off`);
      return this.frames(sec);
    }
    const box = await btn.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    this.enterNear(x, y);
    await this.glide(x, y, 0.85);
    await this.frames(0.15);
    await this.click();
    await this.waitPhoto();
    await this.frames(Math.max(0.1, sec - 1.0 - 4 / this.fps - 0.35));
    await this.fadePointer(0.35);
  }

  /** The pointer goes to a Look button and presses it; the frames end with the button held. It is let go after them. */
  async pressLook(n) {
    const btn = this.page.locator('.r3 [aria-label="Look"] button').nth(n);
    if ((await btn.count()) === 0 || (await btn.isDisabled())) {
      this.note(`Look button ${n + 1} is missing or off`);
      return this.frames(FADE_S);
    }
    const box = await btn.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    this.enterNear(x, y);
    await this.glide(x, y, 0.85);
    await this.frames(0.15);
    await this.frame(async () => {
      this.ptr.down = true;
      await this.page.mouse.down();
    });
    await this.frame(() => {
      this.ptr.down = false;
      this.ringStart = { x: this.ptr.x, y: this.ptr.y, frame: this.frameNo };
    });
    await this.frames(FADE_S + 0.05);
    await this.page.mouse.up();
  }

  /**
   * Two frames so the layer starts loading, then real time (the page clock stands still) until the 360
   * photo is decoded. Without this the photo would pop in a different number of frames on every run.
   */
  async waitPhoto() {
    await this.frames(2 / this.fps);
    // Polled from here: the page's setTimeout is on the stopped clock now. Timers already due (a
    // loader's zero-delay callback) still fire, through flush().
    const end = Date.now() + 30000;
    await sleep(60);
    while (Date.now() < end) {
      const busy = await this.page.evaluate(() => {
        window.__tour.flush();
        return !!window.__room3d.room.getLayer('pano')?.busy;
      });
      if (!busy) break;
      await sleep(60);
    }
  }

  async photo(n, sec) {
    const ok = await this.page.evaluate((i) => {
      const room = window.__room3d.room;
      const pano = room.getLayer('pano') ?? room.layerIds().map((id) => room.getLayer(id)).find((l) => typeof l.goTo === 'function' && typeof l.spots === 'function');
      const spots = pano?.spots?.() ?? [];
      if (!spots[i]) return false;
      pano.goTo(spots[i].id);
      return true;
    }, n);
    if (!ok) this.note(`no photo spot ${n}`);
    else await this.waitPhoto();
    await this.frames(sec);
  }

  async dragCamera(st, sec) {
    const cam = await this.page.evaluate((id) => {
      const cams = window.__room3d.model.cameras;
      const c = cams.find((x) => x.id === id) ?? cams[0];
      return c ? { id: c.id, position: c.position } : null;
    }, st.camera ?? null);
    if (!cam) {
      this.note('no camera to drag');
      return this.frames(sec);
    }
    const [dx, dy] = st.dragCamera;
    const from = await toScreen(this.page, cam.position);
    const to = await toScreen(this.page, { ...cam.position, xFt: cam.position.xFt + dx, yFt: cam.position.yFt + dy });
    if (!from.inside || !to.inside) {
      this.note(`camera ${cam.id} or its drag end is off screen; holding instead`);
      return this.frames(sec);
    }
    this.enterNear(from.x, from.y);
    await this.glide(from.x, from.y, 0.9);
    await this.frames(0.15);
    await this.click(); // select it
    await this.frames(0.45);
    await this.frame(async () => {
      this.ptr.down = true;
      await this.page.mouse.down();
    });
    const dragS = Math.max(1, sec - 0.9 - 0.15 - 0.45 - 0.5 - 0.35 - 3 / this.fps);
    await this.glide(to.x, to.y, dragS, { drag: true });
    await this.frame(async () => {
      this.ptr.down = false;
      await this.page.mouse.up();
    });
    await this.frames(0.5);
    await this.fadePointer(0.35);
  }

  async fixFirst(sec) {
    const btn = this.page.locator('.r3-checks .r3-check-item button').first();
    if ((await btn.count()) === 0) {
      this.note('no Check is failing, so there is no fix button to press');
      return this.frames(sec);
    }
    await btn.scrollIntoViewIfNeeded();
    const box = await btn.boundingBox();
    await this.clickBox(box, sec, { x: box.x + Math.min(40, box.width / 2) });
  }

  // ---------- builder steps (index.html): the pointer stays on screen between them ----------

  /** A target by role and visible name, placeholder or text, optionally inside the chat or the build pane. */
  target(spec) {
    let scope = this.page;
    if (spec.frame === 'room') scope = this.page.frameLocator('#room-frame');
    else if (spec.frame === 'viewer') scope = this.page.frameLocator('#viewer-frame');
    if (spec.within === 'chat') scope = scope.getByRole('region', { name: 'Conversation with the assistant' });
    else if (spec.within === 'pane') scope = scope.getByRole('region', { name: 'What you are building' });
    else if (spec.within && typeof spec.within === 'object') scope = scope.getByRole(spec.within.role, { name: spec.within.name });
    if (spec.role) return scope.getByRole(spec.role, { name: spec.name, exact: spec.exact }).first();
    if (spec.placeholder) return scope.getByPlaceholder(spec.placeholder).first();
    return scope.getByText(spec.text, { exact: spec.exact }).first();
  }

  describe(spec) {
    const what = spec.role ? `${spec.role} "${spec.name}"` : spec.placeholder ? `box "${spec.placeholder}"` : `text "${spec.text}"`;
    const inside = spec.within && typeof spec.within === 'object' ? `${spec.within.role} "${spec.within.name}"` : spec.within;
    return [what, inside && `in the ${inside}`, spec.frame && `in the ${spec.frame} frame`].filter(Boolean).join(' ');
  }

  /** Scroll the target's scrolling box so the target sits near the top (or the middle), eased over `sec`. */
  async scrollTo(spec, align, sec) {
    const loc = this.target(spec);
    await loc.waitFor({ state: 'attached', timeout: 5000 }).catch(() => {
      throw new Error(`Could not find the ${this.describe(spec)} to scroll to.`);
    });
    const plan = await loc.evaluate((target, mode) => {
      let box = target.parentElement;
      while (box) {
        const oy = getComputedStyle(box).overflowY;
        if (/(auto|scroll)/.test(oy) && box.scrollHeight > box.clientHeight + 2) break;
        box = box.parentElement;
      }
      box = box ?? document.scrollingElement;
      document.querySelectorAll('[data-tour-scroll]').forEach((e) => e.removeAttribute('data-tour-scroll'));
      box.setAttribute('data-tour-scroll', '');
      const boxTop = box === document.scrollingElement ? 0 : box.getBoundingClientRect().top;
      const rel = target.getBoundingClientRect().top - boxTop + box.scrollTop;
      const dest = mode === 'center' ? rel - (box.clientHeight - target.getBoundingClientRect().height) / 2 : rel - 24;
      const max = Math.max(0, box.scrollHeight - box.clientHeight);
      return { from: box.scrollTop, to: Math.max(0, Math.min(max, dest)) };
    }, align);
    await this.frames(sec, async (t) => {
      const y = plan.from + (plan.to - plan.from) * easeTrap(t, 0.3);
      await this.page.evaluate((v) => {
        const b = document.querySelector('[data-tour-scroll]');
        if (b) b.scrollTop = v;
      }, y);
    });
  }

  async boxOf(spec) {
    const loc = this.target(spec);
    const box = (await loc.isVisible().catch(() => false)) ? await loc.boundingBox() : null;
    if (!box) throw new Error(`Could not see the ${this.describe(spec)}.`);
    return box;
  }

  /** Glide to a target (spec.at: [fx, fy] inside its box, default the middle), click, hold the rest of `sec`. */
  async clickTarget(spec, sec) {
    const box = await this.boxOf(spec);
    const [fx, fy] = spec.at ?? [0.5, 0.5];
    const x = box.x + box.width * fx;
    const y = box.y + box.height * fy;
    this.enterNear(x, y);
    const glideS = Math.min(0.7, Math.max(0.3, sec - 0.25));
    await this.glide(x, y, glideS);
    await this.frames(0.08);
    await this.click();
    await this.frames(Math.max(1 / this.fps, sec - glideS - 0.08 - 2 / this.fps));
  }

  /** Glide to a target and rest there, no click. */
  async pointAt(spec, sec) {
    const box = await this.boxOf(spec);
    const [fx, fy] = spec.at ?? [0.5, 0.5];
    const x = box.x + box.width * fx;
    const y = box.y + box.height * fy;
    this.enterNear(x, y);
    const glideS = Math.min(0.7, sec);
    await this.glide(x, y, glideS);
    await this.frames(Math.max(1 / this.fps, sec - glideS));
  }

  /**
   * { typeText, into, cps?, submit? }: click the box if it has no focus, type one character every few
   * frames at `cps` characters a second, then Enter after a short beat.
   */
  async typeText(st) {
    const loc = this.target(st.into);
    const focused = await loc.evaluate((el) => el === document.activeElement).catch(() => false);
    if (!focused) await this.clickTarget(st.into, 0.75);
    const every = Math.max(1, Math.round(this.fps / (st.cps ?? 18)));
    for (const ch of st.typeText) {
      await this.frame(() => this.page.keyboard.type(ch));
      for (let i = 1; i < every; i += 1) await this.frame();
    }
    if (st.submit !== false) {
      await this.frames(0.25);
      await this.frame(() => this.page.keyboard.press('Enter'));
    }
  }

  /** Step frames until the target is on screen, at most `maxS` seconds of video. */
  async waitFor(spec, maxS) {
    const loc = this.target(spec);
    const n = Math.round(maxS * this.fps);
    for (let i = 0; i < n; i += 1) {
      if (await loc.isVisible().catch(() => false)) return;
      await this.frame();
    }
    throw new Error(`The ${this.describe(spec)} did not show within ${maxS} s of page time.`);
  }

  /** Step frames until the builder's 3D room is mounted and its camera has been still for three frames. */
  async waitRoom(maxS) {
    const n = Math.round(maxS * this.fps);
    let last = null;
    let still = 0;
    for (let i = 0; i < n; i += 1) {
      const pose = await this.page.evaluate(() => {
        const room = window.__room3d?.room;
        if (!room || room.dragging || (room.fov && room.fov.t < 1) || (room.box && room.box.t < 1)) return null;
        return [...room.camera.matrixWorld.elements, room.camera.fov].map((v) => v.toFixed(5)).join(',');
      });
      still = pose !== null && pose === last ? still + 1 : 0;
      last = pose;
      if (still >= 3) return;
      await this.frame();
    }
    throw new Error(`The 3D room did not open and settle within ${maxS} s of page time.`);
  }
}

// ---------------------------------------------------------------------------
// The tour
// ---------------------------------------------------------------------------
function planTour(opts, examples) {
  const TOUR = LISTS[opts.tour];
  const items = [];
  const skipped = [];
  const exampleOf = (s) => opts.tries.get(s.id) ?? s.example;
  for (const it of TOUR) {
    if (opts.only && !opts.only.includes(it.id)) continue;
    if (it.type === 'shot' && !it.page && !examples.includes(exampleOf(it))) {
      skipped.push(`${it.id} (no example ${exampleOf(it)} in the Example list; it has ${examples.join(', ')})`);
      continue;
    }
    items.push({ ...it, example: it.type === 'shot' && !it.page ? exampleOf(it) : undefined });
  }
  // A card goes only when the next item kept is a shot that followed it in TOUR (or it is `always`).
  const kept = [];
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    if (it.type === 'card' && !it.always) {
      const at = TOUR.findIndex((x) => x.id === it.id);
      const nextShot = TOUR.slice(at + 1).find((x) => x.type === 'shot');
      const nextKept = items.slice(i + 1).find((x) => x.type === 'shot');
      if (!nextShot || !nextKept || nextKept.id !== nextShot.id) {
        if (!opts.only) skipped.push(`${it.id} (card: its shot ${nextShot?.id ?? 'none'} is skipped)`);
        continue;
      }
    }
    kept.push(it);
  }
  return { kept, skipped };
}

async function recordCard(cardPage, cdp, card, file, fps, { fadeIn }) {
  await cardPage.evaluate(({ title, subtitle, kicker }) => {
    document.getElementById('k').textContent = kicker ?? '';
    document.getElementById('k').style.display = kicker ? '' : 'none';
    document.getElementById('t').textContent = title;
    document.getElementById('s').textContent = subtitle ?? '';
    document.getElementById('s').style.display = subtitle ? '' : 'none';
  }, card);
  await cardPage.evaluate(() => document.fonts.ready);
  const writer = new ClipWriter(file, fps);
  const n = Math.round(card.seconds * fps);
  // The title eases in once the cross-fade from the footage has mostly happened.
  const startS = fadeIn ? FADE_S * 0.75 : 0.25;
  let still = null;
  for (let i = 0; i < n; i += 1) {
    const t = clamp01((i / fps - startS) / TITLE_EASE_S);
    if (t >= 1 && still) {
      await writer.write(still);
      continue;
    }
    await cardPage.evaluate((k) => {
      const c = document.getElementById('card');
      c.style.opacity = String(k);
      c.style.transform = `translateY(${(1 - k) * 18}px)`;
    }, easeOut(t));
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', clip: FRAME_CLIP });
    const buf = Buffer.from(data, 'base64');
    if (t >= 1) still = buf;
    await writer.write(buf);
  }
  await writer.close();
  return writer.frames;
}

async function recordShot(page, cdp, shot, file, fps, base) {
  const notes = await setUp(page, shot, shot.example, base);
  for (const n of notes) console.log(`    note: ${n}`);
  // The demo draws its captions per frame (they change mid-shot); the old tour keeps its one line.
  const demoCaptions = !!shot.demo || shot.captionAt !== undefined || shot.steps.some((s) => s.caption !== undefined);
  await page.evaluate((text) => window.__tour.caption(text ?? null), demoCaptions ? null : (shot.caption ?? null));
  await page.evaluate(() => window.__tour.demoCaption(null));
  await page.evaluate(() => window.__tour.pause());
  const writer = new ClipWriter(file, fps);
  const rec = new ShotRecorder(page, cdp, writer, fps);
  if (demoCaptions && shot.caption) rec.setCaption(shot.caption, shot.captionAt);
  else if (demoCaptions && shot.captionAt) rec.capAt = shot.captionAt;
  if (rec.cap && shot.captionCarry) rec.cap.frame = -fps;
  try {
    for (const st of shot.steps) await rec.step(st);
    if (!shot.noStill) {
      rec.ptr.opacity = 0;
      for (let i = 0; i < STILL_FRAMES; i += 1) await rec.frame();
    }
  } finally {
    await writer.close();
    await page.evaluate(() => {
      window.__tour.caption(null);
      window.__tour.demoCaption(null);
      window.__tour.resume();
    }).catch(() => {});
  }
  return writer.frames;
}

/** Join the clips: cross-fades on each side of a card and into a shot with fadeIn, hard cuts between other shots. Every stage keeps one timebase, which xfade needs. */
async function joinClips(clips, fps, outFile) {
  const args = ['-y', '-loglevel', 'error', '-filter_complex_threads', '4'];
  for (const c of clips) args.push('-threads', '2', '-i', c.file);
  const parts = clips.map((c, i) => `[${i}:v]fps=${fps},setpts=PTS-STARTPTS,settb=AVTB[v${i}]`);
  let cur = 'v0';
  let dur = clips[0].frames / fps;
  const starts = [0];
  for (let i = 1; i < clips.length; i += 1) {
    const d = clips[i].frames / fps;
    const fade = clips[i].type === 'card' || clips[i - 1].type === 'card' || clips[i].fadeIn;
    const out = `j${i}`;
    if (fade) {
      const offset = dur - FADE_S;
      parts.push(`[${cur}][v${i}]xfade=transition=fade:duration=${FADE_S}:offset=${offset.toFixed(4)},settb=AVTB[${out}]`);
      starts.push(offset);
      dur = offset + d;
    } else {
      parts.push(`[${cur}][v${i}]concat=n=2:v=1:a=0,settb=AVTB[${out}]`);
      starts.push(dur);
      dur += d;
    }
    cur = out;
  }
  // The last second of footage fades to black.
  parts.push(`[${cur}]fade=t=out:st=${Math.max(0, dur - END_FADE_S).toFixed(4)}:d=${END_FADE_S},format=yuv420p[out]`);
  args.push('-filter_complex', parts.join(';'), '-map', '[out]', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-profile:v', 'high',
    '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-r', String(fps), '-movflags', '+faststart', outFile);
  await run('ffmpeg', args);
  return starts;
}

/** Twelve evenly spaced frames, then one frame of each card, tiled four across, at most 2000 px wide. */
async function contactSheet(video, durationSec, cardTimes, outFile, workDir) {
  const dir = path.join(workDir, 'sheet');
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const times = Array.from({ length: 12 }, (_, i) => ((i + 0.5) * durationSec) / 12).concat(cardTimes);
  let n = 0;
  for (const t of times) {
    n += 1;
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', t.toFixed(3), '-i', video, '-frames:v', '1', '-vf', 'scale=480:-2:flags=lanczos', path.join(dir, `${String(n).padStart(2, '0')}.png`)]);
  }
  const rows = Math.ceil(n / 4);
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1', '-i', path.join(dir, '%02d.png'), '-vf', `tile=4x${rows}:padding=8:margin=8:color=0x0b0c0e`, '-frames:v', '1', '-q:v', '3', outFile]);
  await rm(dir, { recursive: true, force: true });
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const TOUR = LISTS[opts.tour];
  if (opts.list) {
    for (const it of TOUR) {
      if (it.type === 'card') console.log(`${it.id.padEnd(16)} card  ${it.seconds}s  "${it.title}"${it.subtitle ? ` / "${it.subtitle}"` : ''}`);
      else console.log(`${it.id.padEnd(16)} shot  ${it.steps.reduce((a, s) => a + (s.seconds ?? s.hold ?? 0), 0).toFixed(1)}s  ${it.page === 'builder' ? 'builder (index.html), plus waits and typing' : it.page === 'split' ? "room control and trainee's screen" : it.example}`);
    }
    return;
  }
  if (opts.only) {
    const unknown = opts.only.filter((n) => !TOUR.some((s) => s.id === n));
    if (unknown.length) throw new Error(`No segment named ${unknown.join(', ')}. Names: ${TOUR.map((s) => s.id).join(', ')}`);
  }
  await ensureServerReachable(`${opts.base}/room.html`);
  await mkdir(opts.out, { recursive: true });
  const work = await mkdtemp(path.join(opts.out, 'clips-'));
  if (opts.keep) console.log('Keeping clips in', work);

  const { browser, mode, gl } = await launchWithWebGL(chromium, { executablePath: chromiumPath(), gpu: !opts.software, log: (l) => console.log(l) });
  if (mode !== 'gpu') console.log('Warning: software WebGL. The video will be right but slow to record.');
  const close = async () => browser.close().catch(() => {});
  process.once('SIGINT', async () => {
    await close();
    process.exit(130);
  });
  const started = Date.now();
  try {
    console.log(`WebGL (${mode}): ${gl.renderer}`);
    const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: SCALE });
    await context.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
    // Other people save files on the shared dev server. Vite's live updates would swap modules or
    // reload the page mid-shot, so the page gets a websocket that opens and never says anything.
    await context.routeWebSocket(/.*/, () => {});
    await context.addInitScript(PAGE_INIT);
    await context.route(`${opts.base}/__blank__`, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>blank</title>' }));
    await context.route(`${opts.base}/__split__`, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: splitHtml(opts.base) }));
    // The delivered apps' buttons open new tabs; the demo stays in its own tabs.
    await context.addInitScript(() => {
      window.open = () => null;
    });

    const errors = [];
    const watch = (p) => {
      p.on('pageerror', (err) => errors.push(String(err)));
      p.on('console', (msg) => {
        if (msg.type() === 'error' && !/favicon/i.test(msg.text())) errors.push(msg.text());
      });
    };
    const page = await context.newPage();
    watch(page);
    const res = await page.goto(`${opts.base}/room.html`, { waitUntil: 'domcontentloaded' });
    if (!res || !res.ok()) throw new Error(`${opts.base}/room.html answered HTTP ${res ? res.status() : 'nothing'}.`);
    await waitForHook(page);
    const cdp = await context.newCDPSession(page);
    // The real app and the split view each get their own tab, so a builder shot can go on where an
    // earlier one stopped while room.html shots record in between.
    const tabs = { room: { page, cdp } };
    const tabFor = async (kind) => {
      if (!tabs[kind]) {
        const p = await context.newPage();
        watch(p);
        tabs[kind] = { page: p, cdp: await context.newCDPSession(p) };
      }
      return tabs[kind];
    };

    const cardPage = await context.newPage();
    await cardPage.setContent(cardHtml());
    const cardCdp = await context.newCDPSession(cardPage);

    const { kept, skipped } = planTour(opts, await exampleIds(page));
    for (const s of skipped) console.log(`Skipped: ${s}`);
    if (!kept.length) throw new Error('Nothing to record.');

    const clips = [];
    for (let i = 0; i < kept.length; i += 1) {
      const it = kept[i];
      const file = path.join(work, `${String(i).padStart(2, '0')}-${it.id}.mkv`);
      const t0 = Date.now();
      let frames;
      if (it.type === 'card') {
        await cardPage.bringToFront();
        frames = await recordCard(cardPage, cardCdp, it, file, opts.fps, { fadeIn: i > 0 });
      } else {
        const tab = await tabFor(it.page ?? 'room');
        await tab.page.bringToFront();
        console.log(`Recording ${it.id} (${it.page === 'builder' ? 'the builder' : it.page === 'split' ? 'the split view' : it.example})`);
        for (let attempt = 0; ; attempt += 1) {
          try {
            frames = await recordShot(tab.page, tab.cdp, it, file, opts.fps, opts.base);
            break;
          } catch (err) {
            // A shot that continues the app cannot be taken again from where it started.
            if (!isReload(err) || attempt >= 2 || it.continue || it.route) throw err;
            console.log('  the page reloaded, recording this shot again');
            await sleep(1500);
            await tab.page.waitForLoadState('domcontentloaded');
            if (onRoomPage(tab.page)) await waitForHook(tab.page);
          }
        }
      }
      clips.push({ id: it.id, type: it.type, file, frames, fadeIn: !!it.fadeIn });
      console.log(`  ${it.type} ${it.id}: ${frames} frames, ${(frames / opts.fps).toFixed(2)} s, took ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
    if (errors.length) console.warn('Page errors:', [...new Set(errors)].slice(0, 6));

    const outFile = path.join(opts.out, `${opts.tour}.mp4`);
    console.log('Joining the clips...');
    const starts = await joinClips(clips, opts.fps, outFile);
    const info = await probeVideo(outFile);
    const cardTimes = clips.flatMap((c, i) => (c.type === 'card' ? [starts[i] + Math.min(c.frames / opts.fps - FADE_S, 1.2)] : []));
    await contactSheet(outFile, info.durationSec, cardTimes, path.join(opts.out, `${opts.tour === 'tour' ? 'sheet' : `${opts.tour}-sheet`}.jpg`), opts.out);
    if (!opts.keep) await rm(work, { recursive: true, force: true });

    console.log(`\nRecorded: ${clips.map((c) => c.id).join(', ')}`);
    console.log(`Skipped:  ${skipped.length ? skipped.map((s) => s.split(' ')[0]).join(', ') : 'none'}`);
    console.log(`${outFile}  |  ${formatDuration(info.durationSec)}  |  ${info.width}x${info.height} at ${opts.fps} fps  |  ${formatBytes(info.sizeBytes)}`);
    console.log(`${path.join(opts.out, `${opts.tour === 'tour' ? 'sheet' : `${opts.tour}-sheet`}.jpg`)}`);
    // Where each clip starts in the joined video, for the report.
    console.log('Starts:');
    clips.forEach((c, i) => console.log(`  ${formatDuration(starts[i]).padStart(8)}  ${c.type.padEnd(4)}  ${c.id}`));
    console.log(`Took ${((Date.now() - started) / 1000).toFixed(0)} s.`);
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error(`\nroom3d-tour failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
