# G1567: Amber Aperture

An original, single-screen fossil optics puzzle made with vanilla JavaScript and the HTML5 Canvas API. Open `index.html` directly in a modern browser; the game itself has no external assets, libraries, or dependencies. The canvas uses a 960 × 540 logical coordinate system and scales pointer input to match its responsive display size.

## Objective

Tune each amber aperture's iris until its fossil silhouette has a crisp edge, then capture it before the lumen reserve runs out. Captures score from 625 to 1,000 points according to focus. A silhouette can only score once. The objective is complete only after every required outline is recorded.

Level 1 introduces two aperture nodes and iris calibration. Its first-node hint remains until the first successful capture. There are no active resin hazards. Level 2 has three nodes, three independently switchable mirrors, and resin drips that cross the aperture area in cycles. A capture requires the exact mirror angle, an iris radius within five units of the target, and a clear hazard area.

## Controls

| Action | Keyboard | Mouse / pointer |
| --- | --- | --- |
| Select aperture | `1`, `2`, `3` | Click a glowing aperture |
| Adjust iris | `←` / `↓` / `A` decrease; `→` / `↑` / `D` increase; hold to adjust smoothly | Wheel over canvas; click far left/right side of play area to decrement/increment |
| Capture selected silhouette | `Space` or `Enter` | Click selected aperture |
| Rotate selected mirror by exactly 45° | `Q` or `E` | Click its mirror switch below its aperture |
| Retry the current level | `R` | Use the Retry button after a result |
| Toggle sound | `M` | Click the sound icon in the HUD |

Click an aperture to select it, then click the selected aperture again to attempt its capture. Capture feedback distinguishes poor focus, incorrect mirror alignment, active resin collision, duplicate capture, and success. Keyboard and pointer actions use the same game-state checks. Held keyboard input is cleared on window blur.

## Winning route

### Level 1

1. Start the study. Select node 1 (Moth), reduce its iris from 47 to 34 (seven `A` presses), and capture.
2. Node 2 (Fern) is selected automatically. Reduce its iris from 57 to 44 (seven `A` presses), then capture.
3. The two captures finish the level. Click **Next · Level 2**.

The exact target radii are displayed under each open silhouette. A radius difference of five or less captures; smaller differences award more points. Adjustments clamp to 20–60.

### Level 2

1. For Moth, set mirror 1 to 45° with one switch press and set the iris to 32 (nine `A` presses from its starting radius 45).
2. For Fern, set mirror 2 to 90° with two presses and set the iris to 42 (seven `A` presses from 55).
3. For Trilobite, set mirror 3 to 135° with three presses and set the iris to 36 (eight `A` presses from 49).
4. Capture during a quiet or recovery window. The hazard cycle is 8 seconds safe, 3 seconds warning, 4 seconds active, then 5 seconds recovery. A visible status and progress bar show the current phase. Wait out active drips; collision is checked against each drip's bounds and the selected aperture bounds.

The level provides 105 seconds. The route is repeatable: all mirror and radius settings are deterministic, and the safe/recovery windows recur every 20 seconds. A failed level explains the outcome and offers Retry and Play again. Retry fully resets that level; Play again restarts Level 1. Level 1 settings do not share state with Level 2.

## Visuals and sound

The cavern, fossil silhouettes, aperture blades, mirror panels, amber glow, warning indicators, and celebration flash are drawn in Canvas. Iris blades ease toward their set radius. Original Web Audio tones accompany adjustments, warnings, errors, and success. The HUD mute switch works before or during play. The game reads `prefers-reduced-motion` and reduces pulsing/animation when requested.

## Testing and implementation notes

- Checked the four-file structure, local relative script/style paths, level-specific initialization, exact 45° mirror increments, radius bounds, one-time scoring, both-level completion condition, hazard-phase timing, timeout loss, retry reset, and Play again reset by source inspection.
- Canvas pointer coordinates are mapped from the displayed bounding rectangle into the 960 × 540 logical scene; the responsive canvas retains a 16:9 aspect ratio.
- Exactly one `requestAnimationFrame` loop is started. Restarts reset state without starting another loop.
- Browser-driven end-to-end checks (including console, all responsive corners, and repeated restarts) could not be completed in this environment. No browser automation runtime was available during the implementation session.

## AI assistance and team changes

Created with AI assistance in this coding session. No additional team members or external contributors made changes.

## Known issues

- Browser behavior and console output remain unverified here. Modern Canvas `roundRect`, Pointer Events, Web Audio, and `requestAnimationFrame` are expected; an older browser without these APIs may need a newer version.
- The supplied winning route and exact timing have not been played through in a browser in this environment.
