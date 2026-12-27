# State

One Zustand store, `useStore`, from `src/state`. Types are exported from there too.

## Reading and changing state

```tsx
import { useStore } from '../../state';
const design = useStore((s) => s.design);          // pick one field per call
const chooseFix = useStore((s) => s.chooseFix);    // actions are fields too
```

Pick existing fields only. A selector that builds a new array or object on every call (`s => s.checks.filter(...)`) loops forever in React 19. Filter inside `useMemo`, or use `useShallow` from `zustand/react/shallow`. Outside React: `useStore.getState()`.

The store opens with the ultrasound fixture loaded (`phase: 'idle'`), so every screen has a Design from the start. State is saved to `localStorage` and follows changes from other tabs, so `#/room` and `#/viewer` in two windows stay in step. A Viewer's own arrangement and Role stay in their tab (`sessionStorage`), so one Viewer never moves another's tiles.

## Saved state (shared between tabs)

- `design`: the current Design. Never null.
- `approved`: the approved copy, or null. `reviewerName`: who signed it.
- `chat`: `{ id, from: 'designer' | 'agent', text }[]`.
- `phase`: `'idle' | 'asking' | 'drafting' | 'ready'`. `pendingQuestions`: questions still to answer, first one is current. `answers`, `description`, `template`.
- `modeId`: the current Mode. The trainee's screen follows it.
- `viewerLayouts`: this Viewer's own arrangement per Mode id. This tab only. Read `viewerTiles` instead.
- `viewerRoleChoice`: the viewer Role this tab watches as. This tab only. Read `viewerRoleId` instead.
- `cameraLive`: per Camera id, `{ zoomOffset, refocusedAt }`. Live room state, never part of the Design. Use `roomZoom(state, cameraId)` for the zoom a camera holds in the room now (from `liveDesign`). `liveZoom(state, cameraId)` is the same for the draft, for the builder preview.
- `assets`: asset id to data URL. A Design's logo is `assets[design.brand.logoAssetId]`, one fixed id per picture, so the approved copy keeps its own. `assets['asset-logo']` (`LOGO_ASSET_ID`) is only the picture last picked on the start screen or in the builder. The ready Designs start with a made-up logo from `src/fixtures/logos.ts`.

## Derived state (read only, recomputed after every change)

- `checks`, `failCount`, `warnCount`: for the draft (`design`).
- `fixOffers`: `{ check, fixes }[]`, one per failed Check on the draft, two fixes each.
- `diff`: plain sentences for what changed since approval. Empty if nothing approved or still approved.
- `liveDesign`: what live screens (`#/room` and `#/viewer`) show: `approved` once a copy has been signed off, else `design`.
- `liveStatus`: `'preview'` (nothing approved yet), `'approved'` (live screens match the draft), or `'waiting'` (an approved copy is live while a newer or unapproved draft waits for sign-off).
- `liveMode`: the Mode live screens show, matching `modeId` in `liveDesign` or falling back to `liveDesign`'s last Mode.
- `liveChecks`, `liveFailCount`, `liveWarnCount`: Checks for `liveDesign`.
- `viewerRoleId`, `viewerPermission` (`locked | choose | arrange`, for `liveMode` in `liveDesign`).
- `liveTiles`: `{ slot, sourceId, pinned, enlarged }[]`, what the trainee sees now from `liveDesign`, at most four. If this tab's saved layout for `liveMode` names a Source that `liveDesign` lacks, it falls back to `liveDesign`'s own layout.
- `viewerTiles`: the same for the draft (`design` and `currentMode`). The builder preview (`src/ui/grid`) reads it. Before any approval it is the same array as `liveTiles`.
- `canSendForApproval`: no failed Checks on the draft and status is draft.
- `busy`: an agent call is running (not saved). `lastError`: the last agent failure as text, or null (not saved).

Live room actions (`viewerPlace`, `viewerSwap`, `viewerEnlarge`, `setViewerRole`, `refocus`, `nudgeZoom`) and `roomZoom` read `liveDesign` and `liveMode`. `reset` also clears `approved`. `setMode` accepts any Mode in `liveDesign` or `design`. Loading another template (`loadDesign`) or finishing a new draft (`start` -> `answer`) clears `approved` so live screens move to the new Design in preview.

## Actions

Any action that changes the Design bumps `version`, sets status back to `draft` and reruns the Checks.

- `start(template, logo, description)`: logo is a data URL or null. Asks the agent; sets `phase` to `asking` or `ready`.
- `answer(text)`: answers the current question. After the last one, drafts the Design.
- `sendChat(text)`: asks the agent to change the Design; adds both messages to `chat`.
- `chooseFix(fixId)`: applies a fix from `fixOffers`.
- `setMode(modeId)`: switches the Mode. Not a Design change.
- `swapTileSource(sceneId, tileIndex, sourceId)`: Designer swaps a tile's Source. Keeps its Pinned flag.
- `applyRoomEdit(next)`: the 3D room's one edit path (a drop, a nudge, a height or zoom change, Undo move). Takes a whole Design; ignored unless it parses and keeps the same `id`. Goes through the same Design change as every other edit.
- `moveLogo(corner)`: `'tl' | 'tr' | 'bl' | 'br'`.
- `setLogo(dataUrl)`: sets or replaces the logo. `null` removes it.
- `viewerPlace(sourceId, slot)`: Choose or Arrange. Fills a free slot with an offered View. If that View is already on screen, the two trade places.
- `viewerSwap(slotA, slotB)`: Arrange only. Swaps two free tiles.
- `viewerEnlarge(slot)`: Arrange only. Toggles one free tile large. `viewerEnlarge(null)` puts every tile back to equal size.
- `setViewerRole(roleId)`: this tab watches as that viewer Role. Use it when a Design has more than one, such as a supplier who is offered fewer Views.
- `loadDesign(template)`: loads the ready Design for a template from `src/fixtures` (`fixtureFor`, `TEMPLATE_LABELS`) with empty chat, no agent call. `'hands-on-training' | 'classroom' | 'design-review'`.
- `refocus(cameraId)`: sets `cameraLive[id].refocusedAt`. Assumed SDK feature.
- `nudgeZoom(cameraId, delta)`: live zoom, clamped 1x to 20x. The store accepts any camera; the room control app offers it on Camera B only.
- `sendForApproval()`: only when `canSendForApproval`. Status becomes `in_review`.
- `approve(name)`: needs a name, no failed Checks and status `in_review`. Saves `approved`.
- `reset()`: back to the fixture, empty chat.

Viewer actions ignore Pinned tiles and never change the Design.
