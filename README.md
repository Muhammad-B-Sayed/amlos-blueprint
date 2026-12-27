# AMLOS Blueprint

I built this proof of concept for Canon Canada's challenge at the 2026 Brampton AI Innovator Hackathon. Canon said a custom AMLOS app could take about three months to build. Their question was whether AI could help cut that to three weeks. I focused on one part of that problem, figuring out what each camera needs to show before anyone installs it.

My test case was an ultrasound lesson. A trainee watching from another campus needs to see how the instructor holds the probe. A camera might capture the entire room and still leave the trainee guessing where to put their thumb.

[**Download the full demo**](https://github.com/Muhammad-B-Sayed/amlos-blueprint/releases/download/demo/amlos-blueprint-hackathon-demo.mp4) · 2:26 · 1080p at 60 fps · 84 MB · [Chapter guide](https://github.com/Muhammad-B-Sayed/amlos-blueprint/releases/tag/demo)

[![Preview of the camera fix, 3D room editor and trainer and trainee screens. Click to download the full demo.](docs/images/demo.webp)](https://github.com/Muhammad-B-Sayed/amlos-blueprint/releases/download/demo/amlos-blueprint-hackathon-demo.mp4)

The AI drafts a plan for the room and the screens people will use. Code checks the plan against the camera's lens and movement limits. In the sample lab, the hand would occupy just 185 pixels across a tile that calls for 960. Zooming the second camera to 12× gives the hand 2,190 pixels without losing the wide shot. [View the original framing at full size](docs/images/camera-preview.jpg).

A reviewer can inspect the assumptions, sign off and export the plan. The trainer and trainees then use two screens driven by that same plan. Neither screen needs a model call.

Teams didn't have access to the AMLOS SDK. The prototype simulates Camera, Hub and Edge, and uses illustrations in place of live feeds. It doesn't connect to camera hardware or deploy an AMLOS installation.

## Run the demo locally

Use Node.js 22.12 or newer and npm. Run these commands in the project directory.

```sh
npm ci
npm run dev
```

Open [the builder in replay mode](http://localhost:5173/?replay=1#/start). If Vite prints another port, use that port in the link. Replay uses saved responses and needs no API key.

1. Pick **Hands-on training**, keep the example description and click **Design it**.
2. Answer "A practice model only." and "They can arrange their own screen."
3. Find the red box around the hand. Choose **Zoom Camera B on the hand** and compare the new framing.
4. Open **3D room** to move a camera, walk through the room or check its view. Choose **Selected** under **Camera views** to see the framing. The measurements update as you make changes.
5. Select **Send for approval**. Review the remaining warning, enter a sample name and approve the design.
6. Open **Room control** and **Trainee's screen** in the same browser. Switch between Briefing and Scanning in room control. During scanning, the trainee can change the free tiles while the probe and scan stay pinned.

## What I added after the hackathon

I wanted to see what a camera would miss before an installer mounted it. I added a 3D room editor, scan import and a way to compare the model with images of the room.

![The model of Convocation Hall with the framing checks beside it](docs/images/hall.jpg)

Open [the standalone 3D examples](http://localhost:5173/room.html) in a browser with WebGL 2. These examples run independently of the builder.

- **Convocation Hall, University of Toronto.** The model follows published plans. Some heights are estimates. Select **AI panorama** to look around from the centre aisle or the stage. These generated interpretations use public photos as references. The camera checks use the model geometry only.
- **Leipzig council chamber.** Switch between the model and real 360° photos taken from five positions.
- **Captured room.** Try the sample apartment scan or import a scan in the builder. The browser reads the scan locally. A separate scanning app must first turn a phone recording into a supported scan file.

## How it works

React and TypeScript render a shared [Design](src/contract.ts). The model returns structured data. The app uses the same renderer for every room. The [six checks](src/checks/) cover references, camera reach, simultaneous framing, crop sharpness, readable writing and areas that must stay out of a view. The [optics notes](src/optics/README.md) explain the estimates for the Canon CR-N300.

The [builder](src/main.tsx) handles chat, editing and approval. The [delivered apps](src/live.tsx) share browser storage with the builder. Each viewer's layout is local to that tab. Before the first approval the apps preview the draft. After approval they keep the signed version while edits await review. Changing templates replaces the current room. Export any design you want to keep first.

## Optional live drafting

For a new room description, set `OPENAI_API_KEY` in a local `.env.local` file. Set `SIGHTLINE_MODEL` to a model available to your account that supports structured output. Restart the dev server and open [the builder without replay](http://localhost:5173/#/start). The local server calls the OpenAI API, which can incur charges. Keep the server on your own machine.

Use fictional data. The service receives typed descriptions, answers and design data, including labels and edits. It doesn't receive video, scans or the uploaded logo. If a request fails, the prototype can fall back to saved responses. Check the browser console for `agent replay` before treating an example as a live result.

The approval name is a demonstration of the review step. There is no identity verification or cross-device sync. Pixel thresholds are project defaults. A keep-out check applies to the offered crop, and the original camera frame can still contain the excluded area. An installer would need to verify real sightlines, lighting and privacy controls.

## Verification

```sh
npm run typecheck
npm test
npm run build
npm run check:live
```

The last command checks that the delivered apps load neither the assistant nor the 3D editor. To test the previews with and without WebGL, leave the dev server running. Set `CHROMIUM` to your Chrome or Chromium executable if needed and run `node tools/e2e/preview-check.mjs`.

The [demo recorder](tools/e2e/room3d-tour.mjs) drives the real app with replay enabled. It needs Chromium, FFmpeg and FFprobe. Use a new output directory each time.

```sh
node tools/e2e/room3d-tour.mjs --tour demo --base http://127.0.0.1:5173 --fps 60 --out ./recordings/demo
```

## License and credits

The original code and documentation are available under the [MIT License](LICENSE). Third-party assets retain their own licenses. See the [room asset credits](public/room3d/CREDITS.md), [apartment scan credits](public/room3d/scans/CREDITS.md) and [scan test fixture notes](src/ui/room3d/capture/fixtures/README.md).

This is an independent student project. Canon and AMLOS are trademarks of their respective owners. The Canon AMLOS SDK is not included.
