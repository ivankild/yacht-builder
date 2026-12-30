# Yacht Builder

Concept design tool for sailing yachts. Enter length, beam, cockpit type and number of masts; the app suggests hull profiles, mast height and a sail plan, and draws the boat in side, top and front view.

**[Open the app](https://ivankild.github.io/yacht-builder/)**

To run it on your own computer:

    npm install
    npm run dev
    npm test
    npm run build

## How it works

`src/domain` has no React in it. `createDesign(brief, hull, rig, tuning)` is the entry point:

| File | Job |
|---|---|
| `catalog.ts` | Hull families, rigs and cockpits with their design ratios. Edit this to add or retune one. |
| `hull.ts` | Parametric hull surface. All three views and all calculations read from it. |
| `hydrostatics.ts` | Displacement, centres and form coefficients by integration. |
| `stability.ts` | Righting-arm curve from heeled sections, 0 to 180 degrees. |
| `rig.ts` | Masts and sails sized to the target sail area. |
| `appendages.ts` | Keel, rudder and lateral plane. |
| `design.ts` | Solves draft for displacement, balances the helm, estimates weights and reefing. |
| `presets.ts` | Popular production boats, by maker, by decade and by number of masts, with published figures and sources. Add one by copying an entry. |
| `waves.ts`, `seatrial.ts`, `heeled.ts` | Sea states and the motion of a design in wind and waves. |
| `suggest.ts`, `checks.ts` | Ranking and design warnings. |

`src/views` draws SVG in metres mapped to pixels; `src/ui` is the panels. `src/sim` draws the sea trial with three.js and is loaded only when that window opens; the water shader in `sea.ts` must match `elevation()` in `waves.ts`.

Coordinates: x aft from the stem, y to starboard, z up from the design waterline, in metres.

## Settings panel

`src/ui/BriefPanel.tsx` keeps length and beam in view and puts the rest into three groups (hull, rig, deck and steering), one open at a time. `null` in a `Project` means "follow the suggestion, or the production boat". `changes()` in `project.ts` lists what differs from that and drives every Reset link and the count at the bottom; a new setting needs an entry there and in `resetField()`.

All edits go through the reducer in `history.ts`, which gives undo and redo (Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z). A slider drag counts as one step. The history lasts until the page is reloaded.

`Pictures.tsx` holds the small drawings in the controls. Hulls, sail plans, cockpits, rudders and the two shape outlines come from the same geometry as the main drawing, so they follow the current design; the masts, spreaders and steering symbols are fixed. `BoatGallery.tsx` is the window for choosing a production boat.

## Publishing

Every push to `main` runs the tests, builds the app and publishes it to GitHub Pages (`.github/workflows/pages.yml`).

## Comparing

Compare in the header puts up to three other boats, production boats or saved projects, beside the one being edited, which stays editable. `CompareStage.tsx` draws them all to one scale, in a row or over each other; `ComparePanel.tsx` holds the table and the righting arms. Add a figure to the table in `sheet()`. The list lasts until the page is reloaded. The sea trial then runs all of them, each in its own pane with its own water, from the same start and under one camera.

## Presets

A preset replaces the family ratios with published length, waterline, beam, draft, weights and sail plan. Changing length or beam scales them; choosing another hull profile drops them. The hull shape stays the nearest parametric family, adjusted to the boat's stern width and squareness, not the builder's lines, so stability figures for a preset are indicative. `presets.test.ts` checks every entry against its published numbers.

`stern` is the deck width at the transom over beam, measured on published plans. `square` is the share of its bounding box that the midship section fills (triangle 0.5, half circle 0.785, box 1); only a few boats have a public body plan, the rest are estimates. `spreaders` lists the pairs on each mast from the bow. The user can override all three; on a boat without a preset, changing the shape keeps waterline, weight and draft.

`group` puts a boat under a heading other than its maker. `detail` adds a bowsprit. `estimated` lists figures no source gives; the Data tab marks them.

## Limits

The sea trial is a simplified model: buoyancy by strips for heave and pitch, the righting-arm curve for roll, sail and hull forces from general coefficients. The force of breaking crests is calibrated to one published rule of thumb (breakers of 60 % of the length capsize a yacht lying beam-on). On top of that:

- Slamming: each strip that drops into the water feels the rate at which its real section must push water aside, so flat floors hit harder.
- Steering: the boat turns under sail, keel, wave and rudder forces and a helmsman corrects. `heeled.ts` works out how the heeled hull rises, trims and skews, which gives weather helm and lifts the rudder. A broach is counted when it swings 35° off a held course with the rudder hard over or half out.
- Mast: assumed to stand four times the righting moment at 30° with its usual spreaders; longer panels weaken it. The whole rig comes down at once.
- Flooding: only through the companionway, with one bilge pump. Water aboard adds weight and reduces stability.

These four are not calibrated against measurements of a particular boat: compare designs with them, do not read them as limits.

Concept-stage estimates only. Weights are family-typical ratios, not a weight budget. Stability assumes a watertight coachroof, ignores buoyancy of a raised pilothouse, and holds trim fixed. ISO category results are indicative and no substitute for an assessment. No scantlings or rig-load engineering.

## Licence

[MIT](LICENSE)
