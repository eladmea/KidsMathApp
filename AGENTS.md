# Phaser 4 HAS CHANGED

This is a Phaser 4 game (Vite, plain JavaScript). Phaser 4 differs from Phaser 3 in places that matter. For example:

- `RenderTexture` / `DynamicTexture` need `.render()` after drawing;
- masks and FX are now filters;
- `setTintFill` is gone;
- `Math.TAU` is now 2π.

Before writing Phaser code, read the guides that ship with the installed version in `node_modules/phaser/skills/`. Start with `v3-to-v4-migration/SKILL.md`, then the topic you need (`input-keyboard-mouse-touch`, `render-textures`, `scale-and-responsive`, `scenes`, `tweens`, ...). For exact signatures, check `node_modules/phaser/types/phaser.d.ts`.

- Plan and phases: `PHASER_PLAN.md`. The research and design rules are in `PLAN.md`. **How to change things (assets, languages, voice, scenes, skills): `ARCHITECTURE.md`. Follow it.**
- No words in code: UI text through `t()` (`src/i18n/en/<feature>.json`); question words in content packs (`src/content/en/<pack>.js`).
- No emoji drawn directly: use `art()` / `glyph()` from `src/ui/Art.js`.
- New pictures are made with the local ComfyUI and its DreamShaperXL Turbo-Lightning model, always with `scripts/comfy-picture.mjs` and the steps in `ARCHITECTURE.md` "Make a picture with ComfyUI" (the script holds the house prompt and settings, and cuts the picture out), and logged in its table. Don't use another image generator, another model or your own prompt wording.
- Never add things to a shared list: scenes, languages, packs, pictures, sounds and recordings are found by folder.
- Game rules live in `src/curriculum/` and `src/logic/` and must stay free of Phaser, so `npm test` covers them.
- Scenes extend `src/ui/BaseScene.js`: lay out in the 1280 x 720 safe area, and pin edges to `this.view` in `layout()`.
  - Navigate with `go()` / `back()` / `reset()` / `replay()`, never `scene.start` directly, so ← keeps working.
  - Phaser reuses a scene object when the scene starts again, so set every field fresh in `build()`.
  - Never use Phaser's own scene property names for your own fields (`this.input`, `this.time`, `this.tweens`, `this.sound`, `this.add`, `this.cameras`, ...). Overwriting `this.input` silently breaks every tap in the scene.
  - `tag()` the objects a browser test needs to tap.
  - `report()` the scene's state.
- Outlined rounded shapes (`setRounded` + `setStrokeStyle`) need `ui/strokeFix.js` (installed in `main.js`): without it, Phaser 4.2.1 makes NaN corners that some tablet GPUs draw as lines from the top-left corner. Keep it until Phaser fixes `DrawLine`.
- Resize shapes with `setSize(width, height)`. Assigning `rect.width = …` changes nothing on screen in Phaser 4.
- Don't pass functions with optional parameters straight to `.filter`/`.map` (`skills.filter(isAvailable)` passes the index as the language). Wrap them: `.filter((s) => isAvailable(s))`.
- After changing a scene, run `npm run lint`, `npm test` and the walkthroughs (`npm run e2e` against a build; see README), and add checks for new behaviour.
- Never draw pictures (ComfyUI) while walkthroughs run on this PC, and never run them at the same time: both use the one RTX 4060, and the walkthroughs choke (hang, then time out). Finish every picture, then run `npm run e2e:local`. The GitHub runner on this PC also runs the walkthroughs on every push and pull request, so finish drawing before you push. ComfyUI may stay open while the walkthroughs run as long as it is idle (`http://127.0.0.1:8188/queue` shows nothing running or pending): don't stop it, just don't queue pictures until they finish.
- **Bump the version on every feature push to main.** Before pushing a new or changed feature (a game, a screen, a setting, a fix a child would notice), run `npm run bump` and commit `package.json` and `package-lock.json` with it. Pushes that only touch tests, walkthroughs or docs don't bump it. Say the new version when you report the push. It shows on the DEV button and at the bottom of the grown-ups' Settings (see ARCHITECTURE.md, "The DEV button and the version").
- The old Expo app was removed in P5. If you need how it did something, it is in the git history up to commit `86c82f2`.
