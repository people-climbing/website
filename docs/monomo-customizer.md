# Monomo Customizer — Asset & Planning Notes

Notes for building the interactive 3D "Create Your Own Monomo" customizer on the website (using the existing Three.js / React Three Fiber setup).

---

## 1. 3D Asset Requirements (for the 3D Artist)

### File Format
* **Preferred:** `.glb` (single binary file with textures packed inside) — easiest and fastest to load on the web.
* **Also supported:** `.gltf` + `.bin` + separate texture files.

### Outfits & Accessories
Pick one of these two structures depending on how many items you plan to make:

* **Option A — Single `.glb` file (simplest to start):**
  Put the base Monomo and *all* outfit pieces in one `.glb`, with each piece as its own clearly named mesh/group (e.g., `hat_beanie`, `hat_cap`, `shirt_hoodie`, `glasses_shades`). The site will toggle visibility per slot.
* **Option B — Separate `.glb` per item (better for lots of outfits):**
  Export each outfit/accessory as its own `.glb` using the **exact same origin, scale, and skeleton** so players only download what they equip.

### Poses
* **Recommended — Rigged skeleton + named animations:**
  Rig Monomo to a single armature and export each pose as a named **glTF animation/action** (e.g., `pose_idle`, `pose_wave`, `pose_climb`). Each pose can be either a 1-frame static pose or a subtle looping idle animation.
  * *Why:* Clothing weighted to the same skeleton (and rigid props like hats, glasses, or held items parented to a bone such as `Head` or `Hand_R`) will automatically follow every pose, and we can smoothly blend between poses in code.
* **Alternative — Unrigged static meshes per pose:**
  Only practical if you aren't mixing-and-matching outfits across poses (otherwise every outfit has to be sculpted separately for each pose).

### Colors & Materials
* Assign a **distinct named material** to every part that should be independently recolorable (e.g., `mat_body`, `mat_shell`, `mat_eyes`, `mat_shirt_primary`, `mat_shirt_accent`).
* Make the base color/albedo texture of recolorable parts **white or light neutral gray** so runtime color tinting in Three.js stays clean instead of turning muddy.
* Note any parts that need **swappable textures/patterns** (stripes, logos, graphics) instead of flat color tints.

### Web Export Checklist
* [ ] Centered at world origin `(0, 0, 0)`, feet resting on `y = 0`, facing forward (`+Z`).
* [ ] Consistent scale across the base model and any separate accessory files.
* [ ] Clean, consistent naming for meshes, materials, bones, and animations (lowercase with underscores, e.g., `hat_beanie`, `mat_body`, `pose_wave`).
* [ ] Web-friendly poly count (~10k–40k triangles visible at once) and textures (`512×512` or `1024×1024`) so it loads fast on mobile.
* [ ] Apply transforms (scale = `1, 1, 1`, rotation = `0, 0, 0`) before exporting.

---

## 2. Prototype / Kickoff Milestone

You don't need every outfit or pose finished before we start building. A minimal test `.glb` containing:
1. Base Monomo mesh (with skeleton + named recolorable materials)
2. 1–2 test poses (as glTF animations)
3. 1–2 test outfit pieces or accessories

…is enough to build the viewer, lighting, UI, and verify the export pipeline early. Adding the rest of the outfits later is straightforward once the structure is locked in.

---

## 3. Product & Design Decisions to Finalize

* **Customization slots:** Which categories should players pick from?
  * Body / accent colors (curated brand palette vs. full color picker)
  * Eyes / facial expressions
  * Hat / headwear
  * Top / outfit
  * Accessories / held items
  * Pose
  * Background / stage
* **Player actions (all work client-side on the static site, no backend required):**
  * Orbit / zoom camera controls
  * "Randomize" button
  * Download PNG snapshot or stylized "Monomo Card" (with optional custom name)
  * Shareable URL encoding the exact loadout (colors, outfit, pose) in query/hash params
* **Placement & style:** Dedicated route (e.g., `/monomo`) matching the site's existing retro/3D aesthetic, or a standalone visual style?
