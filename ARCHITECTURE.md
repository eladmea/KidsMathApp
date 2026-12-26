# MathPlay architecture

How the game is put together, and how to make the common changes. The rule
throughout: **things are found by folder, not listed in code**, so a change
means adding or replacing files. Two features rarely touch the same file.

```
src/
  main.js                 game config (scenes come from scenes/registry.js)
  scenes/                 one file per screen: *Scene.js registers itself
  ui/                     shared pieces (BaseScene, Button, Narrator, Art, inputs, visuals)
  services/               session, storage, speech, voiceClips, assets, audio, router, testBridge
  logic/                  game rules with no Phaser (unit-tested)
  curriculum/             skills, subjects, age bands, question generators (no words)
  i18n/<language>/*.json  every word on screen, one file per feature
  content/<language>/*.js question content per subject: words, sentences, word banks
  voice/<language>/       recorded sentences (optional, replaces the device voice)
  assets/images/          pictures by key (optional, replaces emoji)
  assets/atlases/         texture atlases of pictures by key (the Fluent emoji)
  assets/sounds/          sound effects by name
```

---

## Change a picture

Drop an image (PNG, WebP, JPG or SVG) into `src/assets/images/`. Its path is its key:

| File | Replaces |
|---|---|
| `islands/math.png` | the Number Island picture on the map |
| `skills/math-pizza.png` | the Pizza Shop card on its island |
| `emoji/1f34e.png` | the 🍎 emoji everywhere a picture is drawn: questions, picture answers, avatars |
| `@he/islands/math.png` | that picture, but only in Hebrew (art with words on it) |

Emoji file names are the emoji's code points in hex, joined with `-`. Variation selectors are dropped. For example:

| Emoji | File name |
|---|---|
| 🍎 | `1f34e` |
| 🐻‍❄️ | `1f43b-200d-2744` |
| ❤️ | `2764` |

`emojiKey()` in `services/assets.js` works out the name for you. Anything without a picture keeps its emoji, so art can arrive one file at a time.

The emoji pictures are Microsoft Fluent Emoji (3D), packed into a few texture atlases in `src/assets/atlases/` so the game starts quickly (one picture file per emoji meant hundreds of downloads before the first screen). After adding a new emoji anywhere in `src/`, run `npm run art:fluent -- <path to a fluentui-emoji checkout>` (the script's header says how to get one) to rebuild them. A picture in `images/emoji/` still wins over the atlas, so a hand-made one stays.

In code, draw pictures with `art(scene, x, y, { key, emoji, size })` or `glyph(scene, x, y, emoji, size)` from `ui/Art.js`, never with `add.text(emoji)`. That way a picture can be swapped without a code change.

A picture from `art()` / `glyph()` may already be scaled to fit its `size`, so grow or shrink it relative to its own `.scale` (`setScale(item.scale * 1.2)`, or tween to the scale it started with), never to a fixed `1`.

For a line of text with emoji in it (a counter like "2 / 5 ⭐ 3", a star row, a header), use `new IconText(scene, x, y, text, style)` from `ui/IconText.js` instead of `add.text`. Each emoji that has a picture is drawn as that picture, and the rest stays text. It takes one line (no word wrap) and has `setText()` and `setOrigin()` like a Text. In Hebrew, the pictures follow the text's right-to-left order.

Sound effects go in `src/assets/sounds/<name>.wav|mp3|ogg`, and you play them with `play(scene, '<name>')`.

Colours and the font live in `ui/theme.js`. Text that must stand out on any background (a score, a number flying up) uses `popStyle(size, color)`, which adds an outline and a drop shadow.

Feedback animations live in `ui/Juice.js`, so every game feels the same: `celebrate(scene, x, y, { number })` on a right answer (sparkles, and the number rising), `oops(scene, x, y)` on a wrong one (a small camera shake and a fading puff, gentle on purpose), `popIn()` / `fadeIn()` for things arriving, `bob()` for a slow idle float, and `settle()` to stop those before a result animation. They follow `?fast`, and skip shaking and floating when the device asks for reduced motion.

---

## Make a picture with ComfyUI

New pictures are made on this PC's **ComfyUI** (`http://127.0.0.1:8188`, workspace `D:\AI\ComfyUI`) with the **DreamShaperXL Turbo-Lightning** model (`DreamShaperXL_Turbo-Lightning.safetensors`). They are drawn as 3D cartoon objects, glossy and simple, so they sit next to the game's Microsoft Fluent 3D emoji. **BiRefNet** (the `comfyui-rmbg` node pack, model `BiRefNet_toonout`) lifts each one off its page. Every agent making a picture uses `scripts/comfy-picture.mjs`, which holds the prompt and the settings, so the pictures stay one family. Canva (used up to November 2026) and PixelLab (pixel art only) are not used any more.

**1. Draw it.** ComfyUI must be running (start it with the comfy-mcp `launch_comfyui` tool, or `comfy launch --background`). Don't draw while walkthroughs run on this PC (`npm run e2e:local`, or the GitHub runner after a push): they share the graphics card and the walkthroughs choke. Draw everything first, stop ComfyUI, then run the walkthroughs or push.

```bash
node scripts/comfy-picture.mjs <image key> "<subject>" [--kind food|object|place|backdrop] [--seed N] [--page-only]
```

- `<subject>` is one thing, written as the game uses it (cornflour is a sack of white powder, not an ear of corn). The script puts it into the house prompt; don't change the prompt for one picture.
- `--kind` picks the house prompt and the size. Each kind's prompt is in the script, next to the food one shown below:
  - `food` (the default): one food, cut out, 384 px.
  - `object`: anything else held or placed (a sign, a chest, a prop), cut out, 384 px. Use `picture-cutout.mjs --size 640` afterwards for a wide one shown big, like the `ui/sign` board.
  - `character`: a friendly animal, head and shoulders (the Pizza Shop customers), cut out, 384 px. The only kind with a face, so its negative prompt leaves out "face, eyes, mouth, animal".
  - `place`: a whole small island, round and floating (the map shows it with its name ribbon), seen from above at three-quarters, cut out, 512 px. "Diorama" in the prompt put the islands on square display bases, so the prompt says "round tropical island" and the negative prompt has "base, platform, board".
  - `backdrop`: a whole screen behind a scene, 1344 × 768, not cut out. It is saved as a 1280 × 720 WebP (about 50 KB) in `src/assets/backdrops/<scene key>.webp` (see "Backdrops" below). The prompt asks for open space in the middle, where the scene's buttons go.
- The script sends ComfyUI its own workflow (no template), so these two prompts are all the model is told. `(word:1.4)` gives a word more weight.
  - Prompt: `(3D cartoon game icon:1.4) of a single <subject>, (inanimate food object:1.3), (stylized toy:1.2), simple rounded shapes, smooth glossy flat colours, minimal texture, bright saturated colours, flat even lighting, floating, centred, (pure white background:1.3)`
  - Negative prompt: `(face, eyes, mouth, smile, character, mascot, animal, bird:1.6), (photo, realistic, photorealistic:1.5), detailed texture, (shadow, drop shadow, cast shadow, floor, ground, reflection:1.4), text, label, letters, logo, watermark`
  - Settings: 1024 × 1024, 20 steps, CFG 7, `dpmpp_2m` / `karras`. To compare, the script takes `--steps`, `--cfg`, `--sampler`, `--scheduler`, `--model`, `--prompt`/`--negative` and `--tag` (added to the saved names); `--shape <png> --denoise N` repaints a simple drawing instead of starting from noise. Keep the house settings for game pictures.
- The model draws real-looking objects unless told "cartoon", and "cartoon" makes it give some foods a face (an onion, most often). Draw four seeds and keep one without a face. Writing "no face" or "no eyes" in the prompt draws one.
- Leave "chicken" out of a food's subject: it draws the bird. "Slice of raw pink poultry meat fillet (lying flat:1.2)" works.
- A burger's parts on their own (a bun half, a patty) come out as whole burgers or loaves, so the burger stack keeps its emoji. Slices (banana, olive) come out whole or as rings; the muffins are decorated with the whole banana picture.
- Faces keep coming back on fruit and cakes (pineapple, muffin, carrot): draw four and keep one without. A cake comes with its own candles, so Birthday Cake keeps its SVG cake (its candles are placed by the scene).
- An egg comes out cracked, halved or with a face; "(whole closed egg:1.4), plain light brown oval, standing upright" gives an egg in an egg cup, which reads well.
- A bag or sack of white powder fills with sweets (the prompt's bright colours); "(heap of white flour:1.4) in a small wooden scoop" gives flour in a wooden bowl.
- "Flat even lighting" and "floating" keep the shadow faint; BiRefNet removes what's left.
- Bottles, jars and packets: describe a plain container ("plain red plastic squeeze bottle, blank smooth bottle") and leave the product's name out. With "no label" or the product's name, the model prints a label with nonsense letters.
- **When the model won't draw it** (a peeled banana, a straw on its own, plain whipped cream, an empty board: it adds a glass, a cup or a knife every time), draw the shape simply yourself (a 1024 × 1024 PNG on white: flat colours, a few outlines) and let the model paint over it: `--shape <png> --denoise 0.55` to `0.65`. Less denoise keeps the shape, more makes it look like the house style.
- **Two frames of an animation** (an animal with its mouth shut and open): the model can't be told to draw the same animal twice. Pick one page, paint the change onto it (a dark open mouth, or the muzzle's colour and a smile line over the mouth), and repaint it with `--shape <painted page> --denoise 0.4`: the animal stays the same and only the mouth changes. Then cut both out with `picture-cutout.mjs <one> <key> --frame <other>`, so the two are trimmed to the same box and don't jump when swapped.
- About 20 seconds a picture on the RTX 4060, and free, so draw a few seeds (`--seed 1` to `4` with `--page-only`) and keep the one that reads best at 56 px.
- Each try is saved in `.comfy-pages/` (not committed): `<key>.seed<N>.png` (the page) and `<key>.seed<N>.cut.png` (BiRefNet's transparent cutout).

**2. Into the game.** Without `--page-only`, the script finishes with `node scripts/picture-cutout.mjs <cutout> <image key>`. Run that yourself on the try you picked. It trims the margins and saves a 384 px WebP (about 25 KB) at `src/assets/images/<key>.webp`.
- Every picture loads when the game starts, so keep the 384 px size.
- One file per key: when a WebP replaces an SVG or PNG of the same key, delete the old file.
- Check the result on a dark and on a wooden background before committing. Scraps of shadow and a nibbled edge show up there.
- `picture-cutout.mjs` can still cut a picture off a plain white page itself (`--pale` for a light subject), for a page made without BiRefNet.

**Backdrops.** A painted backdrop is too big to load with everything else at the start, so `src/assets/backdrops/<name>.webp` loads when its scene is opened, together with the scene's recordings (`voiceReady` in `ui/BaseScene.js`). `name` is the scene's key (`Profiles`); a scene can pick another with `static backdropName(data)`. For example, `CreateProfile` uses the `Profiles` beach, and an island will use one per subject. In `build()`, call `this.addBackdrop(color)` first. It fills the whole screen (cropping the edges on wider or squarer screens; `logic/backdrop.js`) and is resized with the screen, and without a file the scene shows `color`. Keep the middle of a backdrop calm: the scene's own buttons go there. The model still draws busy pictures. A scene with light, see-through cards or pale text passes `{ wash: 0.5 }`, which lays its old colour over the picture at that strength (Games, Sticker Book, Fun Break, Today's Adventure, Results). The islands put their stop names on white labels when painted. Every scene calls `addBackdrop`, so a scene gets its picture just by adding the file. The Parent Dashboard stays plain on purpose.

**Which key.** `emoji/<code points>` replaces that emoji everywhere in the game, and the emoji may mean something else in another game. A Kitchen Cove ingredient therefore uses `kitchen/food/<ingredient key>` instead (`food()` in `ui/KitchenArt.js`), with its emoji as the fallback. For example, 🌽 is the corn topping on a pizza but cornflour in the kitchen.

**Made so far** (add a line for each new picture):

| Key | Subject in the prompt | Seed |
|---|---|---|
| `emoji/1f32d` (🌭) | hot dog: a pink sausage in a long soft bread bun with a wavy line of ketchup | 1 |
| `kitchen/sausage` | plain cooked pink sausage | 3 |
| `kitchen/food/onion` | whole brown onion | 2 |
| `kitchen/food/garlic` | whole white garlic bulb | 3 |
| `kitchen/food/chicken` | slice of raw pink poultry meat fillet (lying flat:1.2) | 3 |
| `kitchen/food/ketchup` | red squeeze bottle of tomato sauce, plain blank red plastic body, white cap | 2 |
| `kitchen/food/egg` | (whole closed egg:1.4), plain light brown oval, standing upright | 2 |
| `kitchen/food/cornflour` | (heap of white flour:1.4) in a small wooden scoop, matte white powder | 4 |
| `kitchen/food/soySauce` | small glass bottle of dark brown sauce with a red cap, plain blank glass | 3 |
| `kitchen/food/oil` | tall glass bottle of golden yellow cooking oil, plain blank glass | 4 |
| `ui/sign` (kind `object`; the cutout cropped to the board, rows 240–462, then `--size 640`) | (big wide wooden signboard:1.3), one large blank rectangular plank on two short wooden posts, plain smooth light wood face | 2 |
| backdrop `Profiles` (kind `backdrop`) | a sunny sandy beach at the edge of a calm turquoise sea, small green islands far away on the horizon, blue sky with a few soft white clouds | 2 |
| `islands/math` (kind `place`, 512 px) | an island with colourful stacked toy building blocks and a little hill | 1 |
| `islands/literacy` (kind `place`) | an island with a small forest of round green trees and big colourful toy alphabet blocks | 3 |
| `islands/science` (kind `place`) | an island with a calm blue lagoon, palm trees, green plants and flowers | 2 |
| `islands/logic` (kind `place`) | an island with (giant colourful jigsaw puzzle pieces:1.5) standing on a rounded green hill | 2 |
| `islands/sel` (kind `place`; stray flowers at the page corners masked off with an ellipse before the cutout) | an island garden full of pink and yellow flowers with a small heart-shaped pond | 2 |
| `islands/kitchen` (kind `place`) | an island with a little wooden beach hut kitchen with a red striped awning and a cooking pot | 2 |
| `ui/boat` (kind `object`) | small red and white wooden rowing boat, empty, seen from the side | 4 |
| `ui/chest-closed` (kind `object`) | wooden treasure chest with gold trim, lid closed | 1 |
| `ui/chest-open` (kind `object`) | open wooden treasure chest full of shiny gold coins and colourful gems | 1 |
| backdrop `WorldMap` | a wide calm turquoise sea seen from high above, soft gentle ripples, lighter shallow water near the bottom, a strip of light blue sky with soft white clouds at the very top | 3 |
| backdrop `Island-math` | close-up of a tropical island with colourful stacked toy building blocks along its edges, seen from above, a wide open flat sandy clearing across the middle, the turquoise sea around the edges | 2 |
| backdrop `Island-literacy` | close-up of a tropical island with round green trees and colourful toy blocks along its edges, seen from above, a wide open flat sandy clearing across the middle, the turquoise sea around the edges | 4 |
| backdrop `Island-science` | close-up of a tropical island with palm trees, green plants, flowers and a small blue lagoon along its edges, seen from above, a wide open flat sandy clearing across the middle, the turquoise sea around the edges | 2 |
| backdrop `Island-logic` | close-up of a tropical island with giant colourful jigsaw puzzle pieces and rounded hills along its edges, seen from above, a wide open flat sandy clearing across the middle, the turquoise sea around the edges | 3 |
| backdrop `Island-sel` | close-up of a tropical island garden with pink and yellow flowers along its edges, seen from above, a wide open flat sandy clearing across the middle, the turquoise sea around the edges | 3 |
| backdrop `Island-kitchen` | close-up of a tropical island with a little wooden beach hut kitchen and fruit trees along its edges, seen from above, a wide open flat sandy clearing across the middle, the turquoise sea around the edges | 2 |
| backdrop `Games` (wash 0.35) | a sunny beach playground with colourful toy blocks, balls and a little slide along the edges, smooth pale sand in the middle, soft blue sky | 3 |
| backdrop `StickerBook` (wash 0.55) | a cosy wooden treehouse room with warm golden light, wooden shelves with little toys along the edges, a plain soft yellow wall in the middle | 2 |
| backdrop `FunBreak` (wash 0.5) | a bright party lawn with balloons and colourful bunting along the edges, soft pink and blue sky | 2 |
| `rules/rock` (kind `object`; Rule Blocks, on the board and on its block) | smooth round grey boulder rock | 2 |
| `rules/tree` (kind `object`) | round green leafy tree with a short brown trunk | 4 |
| `rules/pond` (kind `object`) | small round pond of clear blue water with a green lily pad, seen from above | 3 |
| `rules/honey` (kind `object`; a honey pot came out as a white pot every time) | round amber glass jar full of golden yellow honey with a wooden lid | 2 |
| `rules/solid` (kind `object`; the SOLID block) | solid block of grey stone bricks, a small piece of brick wall | 2 |
| `rules/light` (kind `object`; the LIGHT block) | single soft white feather | 1 |
| `rules/goal` (kind `object`; the GOAL block) | shiny golden star | 4 |
| backdrop `BeatRunner` (wash 0.35; a desert with cacti in it had one right on the course, looking like an obstacle, so no cacti) | a sunny desert with smooth soft orange sand dunes and red rock mesas far away on the horizon, a wide clear pale blue sky with a few small white clouds | 2 |
| `jump/hero` (kind `character`; Jump Quest's runner, drawn facing left and flipped to run right) | a cute little white bunny running, whole body seen from the side facing right, wearing a small red scarf | 2 |
| backdrop `JumpQuest` (wash 0.15) | a bright sunny meadow with soft rolling green hills and a few round trees far away, a wide clear blue sky with a few small white clouds | 1 |
| `rhyme/hero` (kind `character`; Rhyme Runner's runner) | a cute little brown hedgehog running, whole body seen from the side facing right, wearing small blue sneakers | 2 |
| backdrop `RhymeRunner` (wash 0.2) | a sunny storybook forest clearing with soft round green trees and bushes around the edges, a few small mushrooms and flowers, a wide open flat light green meadow across the middle, soft blue sky at the top | 2 |
| backdrop `FlingFort` (wash 0.2; crates for the fort came out in perspective or with faces, so its blocks are drawn shapes) | a sunny green grassy valley with soft round hills and a small stone castle on a far away hill, a wide clear blue sky with a few small white clouds | 1 |
| backdrop `Adventure` (wash 0.55) | a sunny calm sea with a sailing ship and a small island far away on the horizon, soft blue sky with a few clouds | 4 |
| `kitchen/grater` (kind `object`) | metal box grater with rows of small sharp holes and a black handle on top, standing upright | 4 |
| `kitchen/knife` (kind `object`) | small kitchen knife with a shiny silver blade and a wooden handle, lying flat sideways | 1 |
| `kitchen/whisk` (kind `object`) | metal balloon whisk with a red handle | 4 |
| `kitchen/eggShell` (kind `object`) | two empty halves of a broken light brown eggshell with jagged edges, side by side | 2 |
| `kitchen/food/eggCracked` | raw egg cracked open, (round orange yolk in clear runny egg white:1.4), seen from above, lying flat | 1 |
| `kitchen/food/onionChopped` | (small round pile of tiny diced white onion cubes:1.4), little pale square pieces ("chopped white onion pieces" drew whole onions and garlic in every try) | 7 |
| `kitchen/food/carrotGrated` | (small heap of grated orange carrot shreds:1.4), thin orange strands | 3 |
| `kitchen/food/zucchiniGrated` | (small heap of grated green zucchini shreds:1.4), thin pale green strands | 2 |
| backdrop `Results` (wash 0.55) | a sunny beach celebration with balloons and confetti along the edges, soft blue sky | 2 |
| `kitchen/food/turkey` | (raw minced meat:1.4) in a small white bowl, soft pale pink, fine crumbly texture | 2 |
| `kitchen/food/oats` | small wooden bowl of dry rolled oat flakes | 1 |
| `kitchen/food/carrot` | whole orange carrot with green leaves | 4 |
| `kitchen/food/oliveOil` | small green glass bottle of olive oil, plain blank glass | 4 |
| `kitchen/food/banana` | single ripe yellow banana | 3 |
| `kitchen/food/coconutOil` | small white jar of coconut oil, plain blank jar, half a brown coconut beside it | 4 |
| `kitchen/food/honey` | small glass jar of golden honey with a wooden honey dipper, plain blank jar | 4 |
| `kitchen/food/wholeFlour` | (heap of light brown flour:1.4) in a small wooden scoop, matte powder | 4 |
| `kitchen/food/bakingSoda` | small round white tub with a white lid, plain blank tub | 3 |
| `kitchen/food/bakingPowder` | small round blue tub with a blue lid, plain blank tub | 4 |
| `kitchen/food/cinnamon` | two brown cinnamon sticks | 4 |
| `kitchen/food/zucchini` | whole green zucchini courgette | 3 |
| `kitchen/food/parsley` | small bunch of fresh green parsley | 3 |
| `kitchen/food/strawberries` | three red strawberries with green leaves | 2 |
| `kitchen/food/milk` | glass bottle of white milk, plain blank glass | 2 |
| `kitchen/food/yogurt` | small white bowl of white yogurt | 3 |
| `kitchen/food/vanilla` | two long dark brown vanilla pods | 1 |
| `kitchen/cooking/burgers` (`cook.picture`) | two round turkey burger patties cooking in a black frying pan | 4 |
| `kitchen/cooking/omelette` | round yellow vegetable omelette in a black frying pan | 4 |
| `kitchen/cooking/muffins` | six banana muffins in a metal muffin tray | 4 |
| `kitchen/serve/muffin` (also `skills/kitchen-muffins`) | (plain brown muffin cake:1.3) in a paper case, domed golden brown top | 4 |
| `kitchen/serve/omelette` (also `skills/kitchen-omelette`) | folded yellow vegetable omelette on a small white plate | 3 |
| `kitchen/serve/smoothie` (also `skills/kitchen-smoothie`) | tall glass of pink strawberry smoothie with a straw | 1 |
| `skills/kitchen-burgers` | turkey burger with lettuce and tomato in a sesame bun | 3 |
| `kitchen/serve/strawberry` | single red strawberry with green leaves | 3 |
| `kitchen/serve/salad` | small white bowl of green salad | 2 |
| `kitchen/cup` (kind `object`) | small white measuring cup with a handle, plain blank cup | 3 |
| `kitchen/spoon` (kind `object`) | single silver measuring spoon | 1 |
| `kitchen/jug` (kind `object`) | clear glass measuring jug with a handle, plain blank glass | 2 |
| `kitchen/scale` (kind `object`) | small white kitchen scale with a round dial and a flat top | 1 |
| `kitchen/bowl` (kind `object`) | big empty light blue mixing bowl | 1 |
| `kitchen/sponge` (kind `object`) | yellow and green kitchen sponge | 1 |
| `pizza/rollingPin` (kind `object`) | wooden rolling pin with two handles | 1 |
| `pizza/baked` | whole round baked cheese pizza seen from above, no toppings | 1 |
| `toppings/mushroom` | single white mushroom slice seen from above | 1 |
| backdrop `PizzaShop` (wash 0.62) | a cosy little pizzeria with a brick pizza oven and a wooden counter along the edges, warm light | 2 |
| backdrop `BirthdayCake` (wash 0.62) | a happy birthday party room with balloons and bunting along the edges, pastel colours | 2 |
| backdrop `Memory` (wash 0.45) | a cosy wooden table top seen from above, soft warm light | 3 |
| backdrop `NumberPairs` (wash 0.45) | a calm soft purple playroom with toy shelves along the edges | 3 |
| backdrop `Garden` (wash 0.45) | a sunny garden with a fence and flowers along the edges, a soft lawn in the middle | 2 |
| backdrop `PathRace` (wash 0.45) | a sunny meadow with a little toy race track along the edges | 2 |
| backdrop `BubblePop` (wash 0.3) | a calm underwater scene with soft blue water, seaweed and coral along the edges | 2 |
| backdrop `ChipToss` (wash 0.45) | a cheerful fairground stall with striped awning along the top edge | 3 |
| backdrop `DanceTap` (wash 0.45) | a colourful little party stage with soft spotlights along the top | 2 |
| backdrop `BalloonBreath` (wash 0.3) | a calm soft blue sky with a few fluffy clouds, peaceful | 2 |
| backdrop `BalanceScale` (wash 0.45) | a sunny market stall with wooden crates of fruit along the edges | 2 |
| backdrop `BlockFit` (wash 0.45) | a cosy playroom floor with soft rugs, toy shelves along the edges | 2 |
| backdrop `BlockTower` (wash 0.45) | a sunny playroom with a wooden floor and toy shelves along the edges | 2 |
| backdrop `BunnyPop` (wash 0.3) | a sunny green meadow with flowers and little hills along the edges | 2 |
| backdrop `FeelingsFriends` (wash 0.45) | a cosy living room with soft cushions along the edges, warm light | 3 |
| backdrop `FreezeZoo` (wash 0.45) | a friendly sunny zoo with trees and fences along the edges | 2 |
| backdrop `LetterCatcher` (wash 0.45) | a sunny park with trees along the edges, soft grass in the middle | 2 |
| backdrop `PushRoll` (wash 0.45) | a sunny park lawn with trees along the edges | 3 |
| backdrop `RoboPath` (wash 0.45) | a soft futuristic toy workshop with gentle blue light | 3 |
| `kitchen/sink` (kind `object`; replaces the SVG) | white kitchen sink with a wide empty basin and a curved silver tap, seen from the front | 3 |
| `kitchen/serve/smoothieCup` (the glass the child dresses) | big tall clear drinking glass filled with smooth plain pink milk, flat smooth top, (empty glass rim:1.3) | 3 |
| `kitchen/food/bananaPeeled` (`--shape` a drawn half-peeled banana, denoise 0.6) | half-peeled banana, soft pale cream banana fruit on top, yellow peel folded down in three strips | 1 |
| `kitchen/deco/straw` (kind `object`, `--shape` a drawn bent striped straw, denoise 0.55) | single red and white striped bendy drinking straw | 1 |
| `kitchen/deco/cream` (`--shape` a drawn stacked swirl, denoise 0.6) | swirl of fluffy white whipped cream | 2 |
| `kitchen/deco/umbrella` (kind `object`) | small open paper cocktail umbrella, pink and yellow, on a thin wooden stick | 2 |
| `kitchen/deco/cherry` | single red cherry with a stem | 3 |
| `kitchen/deco/kiwi` | (round slice of green kiwi fruit:1.4), seen from above, little black seeds | 2 |
| `kitchen/deco/blueberries` | three round dark blue blueberries | 2 |
| `kitchen/deco/mint` | two fresh green mint leaves | 3 |
| `pizza/board` (kind `object`, `--shape` a drawn round board with wood lines, denoise 0.65, `--size 640`) | round wooden chopping board with a short handle, warm brown wood with wood grain, seen from directly above | 2 |
| `pizza/animals/<id>` and `<id>-open` (kind `character`; one frame drawn, the other painted and repainted at denoise 0.4, cut out with `--frame`) | brown bear, white bunny with long ears, orange fox, panda, green frog, brown monkey, lion with a golden mane, pink pig (… with its mouth closed / wide open) | bear 2, bunny 2, fox 2, panda 1, frog 2, monkey 1, lion 1, pig 4 |
| `letterHide/book` (kind `object`) | closed thick red picture book standing upright | 2 |
| `letterHide/hat` (kind `object`) | round blue sun hat with a wide brim | 2 |
| `letterHide/clock` (kind `object`) | round red alarm clock with two silver bells on top | 2 |
| `letterHide/guitar` (kind `object`) | small orange toy guitar | 1 |
| `letterHide/robot` (kind `object`) | small silver and blue toy robot standing | 2 |
| `letterHide/ball` (kind `object`; seeds 1-2, a red and white ball, looked like a famous game's ball) | colourful striped beach ball with red, yellow and blue stripes | 3 |
| `letterHide/apple` | single shiny red apple with a green leaf | 1 |
| `letterHide/lemon` | single yellow lemon with a green leaf | 2 |
| `letterHide/cake` | round pink birthday cake with white cream | 1 |
| `letterHide/car` (kind `object`) | small red toy car seen from the side | 1 |
| `letterHide/flower` (kind `object`) | big pink flower in a small clay flower pot | 2 |
| `letterHide/bucket` (kind `object`) | yellow plastic beach bucket with a handle | 2 |
| `letterHide/balloon` (kind `object`) | single round red balloon on a string | 2 |
| `letterHide/train` (kind `object`) | small green toy steam train engine seen from the side | 1 |
| backdrop `LetterHide-room` (wash 0.3; seed 2 had letters painted on the wall) | a cosy children's bedroom seen from the front, a soft rug on a wooden floor, toy shelves and a window along the edges, a wide open floor in the middle | 1 |
| backdrop `LetterHide-kitchen` (wash 0.3) | a bright cheerful kitchen seen from the front, cupboards and a window along the edges, a long wooden table top across the bottom half | 1 |
| backdrop `LetterHide-forest` (wash 0.3) | a sunny friendly forest clearing seen from the front, round green trees and bushes along the edges, soft green grass across the bottom half | 1 |
| backdrop `LetterHide-park` (wash 0.3) | a sunny children's park seen from the front, trees, flowers and a little fence along the edges, soft green lawn across the bottom half | 1 |

---

## Add a language

1. **UI text.** Copy `src/i18n/en/` to `src/i18n/<code>/`, for example `he`. Translate the JSON values but keep the keys.
   - In `_meta.json`, set `name` (shown in the picker), `dir` (`"rtl"` for Hebrew or Arabic) and `speech` (the BCP 47 code for voices, for example `"he-IL"`).
   - `"default": true` in one language's `_meta.json` makes the game open in it (and list it first in the picker) before a child is picked. **Hebrew is the default** (November 2026). When every child on the device plays in one language, "Who's playing?" opens in theirs instead (`startLanguage()` in `logic/profiles.js`), so an all-English family sees English; English stays the fallback for keys a language leaves out. The unit tests start in English (`tests/setup/english.js`); a test that needs Hebrew calls `setLanguage('he')`.
   - Keys you leave out fall back to English.
   - Plurals are objects with forms `one` / `two` / `few` / `many` / `other` (`Intl.PluralRules`), and `{name}` fills in a value.
2. **Question content.** Add `src/content/<code>/<pack>.js` for each subject the language has: `math`, `literacy`, `science`, `logic`, `sel`.
   - A pack exports the same names as the English one: the data tables plus `say`, the phrase functions.
   - Phrase functions are plain JavaScript, so each language handles its own grammar (plural nouns, Hebrew number gender, word order).
   - A pack can also export `generators` to replace a question generator for that language, for example a different reading curriculum. Then it doesn't need to match English's data.
   - A subject without a pack shows its quiz skills as 🚧 Soon in that language. A question never comes out in the wrong language.
3. **That's all.** The language picker appears on "New player" once there's more than one language, and each child keeps their own. Grown-ups can change each child's language in the Parent Dashboard under ⚙️ Settings → 🌐 Language. The voice speaks the text's language. A separate voice language would mean producing every spoken line, questions included, in a second language, so it isn't built yet.

`npm test` checks the language files:
- every key the code uses exists in English;
- other languages only use keys English has;
- other packs offer what English's do.

Right-to-left (`dir: "rtl"`, e.g. Hebrew):
- Every Phaser text is drawn right to left by `ui/rtlText.js` (rules in `logic/bidi.js`). Don't use Phaser's own `rtl` style: it right-aligns every line.
- Sums stay left to right inside a sentence ("כמה זה 5 − 2?"), and lines with no Hebrew letters are untouched.
- The page's `lang` and `dir` follow the language, so name fields and notes type right to left.
- Layouts are not mirrored: pictures, number lines and sums read left to right in Hebrew too. Rows the child reads in order (quiz answers, Word Builder slots and tiles, story panels) run right to left, so the first one read aloud is on the right (`side()` in `ui/QuizInputs.js`).
- Hebrew text addresses the child in the plural ("בחרו", "בואו נספור"), so it is never only for boys or only for girls.

---

## Record the voice

The game speaks sentence by sentence. Each sentence has a **clip ID** made from the words it speaks. A recording saved as `src/voice/<language>/<clip id>.mp3` (or `.m4a`, `.ogg`, `.wav`) plays instead of the device's text-to-speech. Anything not recorded still uses the device voice, so recordings can be added a few at a time.

**One recording per spoken words (decided November 2026).** Listening side by side showed that the voice says a sentence the same way whatever its ending (`.` `!` `?` `…` or none), its capital letters, or whether a number is written as a digit or a word. "Cat.", "cat", "cat!" and "Cat?" are one recording; so are "5", "5!" and "Five!", and in Hebrew "5" and "חמש!". So the clip ID is made from the sentence's **spoken form** (`spokenForm()` in `src/services/voiceClips.js`): lower case, punctuation removed, and whole numbers 0–20 written as the language's number words (`NUMBER_WORDS` in its math pack). Math signs (`+`, `×`, `=`) and bigger numbers stay as they are. Only the recording is shared: the screen still shows the text exactly as written, so never change on-screen text to get a match.
- **Before adding a spoken line, look for its recording first.** `npm run voice:lines -- <language> --missing` lists only lines that have no recording under their spoken form. A line that differs from a recorded one only by punctuation, capitals or digits vs words needs no new recording.
- `npm run voice:lines` lists each spoken form once (its most common text is the one recorded), and every place it's used.
- A new rule like this one changes every clip ID. Rename the recordings rather than recording them again: work out each file's new ID from its sentence (the old `voice-generator/sentences_*.txt` gives the text), keep one file per new ID, then run `npm run voice:lines -- <language> --txt`. That is how the merge of November 2026 was done (390 recordings, 1.9 MB, removed).

English recordings are made with a free AI voice (Kokoro) by **`voice-generator/`**, a separate folder that isn't part of the game. Use it like this:

```bash
npm run voice:lines -- en --txt            # every sentence to record -> voice-generator/sentences_english.txt
cd voice-generator && python generate.py --install   # records the new ones, copies them into src/voice/en/
```

Hebrew works the same way with `he` and `sentences_hebrew.txt` (`--file sentences_hebrew.txt`), but is recorded with Google's Gemini text-to-speech, voice Erinome: paid (about $3 for every Hebrew sentence), allowed in a game that is sold, and each sentence is told how to sound (excited praise, gentle misses, curious questions). It needs `GEMINI_API_KEY`. See `voice-generator/README.md` for setup.

`npm run voice:lines -- en` (without `--txt`) writes a CSV instead, with where each line is used. `--missing` lists only what isn't recorded yet.

**Writing text that is spoken.** Recordings are per sentence, so spoken text should reuse sentences:
- **No names in spoken lines.** "Hi! Pick an island to play.", not "Hi, Mia!". The screen can still show the name: `narrator.say(spoken, { show: shown })`.
- **Put what varies in its own short sentence.** "Bear wants a pizza! Three toppings, please!" rather than one sentence with both. Read choices as one sentence each ("Ring. Tree. Or goat?") and numbers on their own ("Which number is bigger? 81. Or 64?").
- **A new spoken template** (`{count}` and so on) needs its values listed in `templateValues()` in `src/services/voiceLines.js`. Game phrases from a content pack are listed in the same file. `npm test` fails if a spoken template has no values.
- **Older children's questions are recorded too**, so a level never mixes the recorded voice with the device voice. Only the skills where nearly every question has new numbers (adding and taking away within 100, the number line to 1000: `DEVICE_VOICE_GENERATORS` in `src/services/voiceLines.js`) use the device voice, for the whole level.

Letter sounds for Word Builder (`soundSpeech` in the literacy pack: "mmm", "buh") are sentences too, so they are recorded the same way.

**One recording for "sss", "sss." and "sun. sss."** Because recordings are found by spoken words (above), a letter sound or a word recorded on its own is reused when a game says it as a sentence of its own (Letter Catcher's "sun. sss.").

**Letters and numbers.** They stay in the one folder per language, like every recording: the file name comes from the text, so the same letter or number said anywhere already plays the same file. `groups.json` keeps track of them as the `letters` and `numbers` groups, and `tests/letterCatcher.test.js` fails if a letter sound or a Letter Catcher word has no recording.

---

## Add a screen or a game

1. Create `src/scenes/<Name>Scene.js` extending `ui/BaseScene.js` with `static key = '<Name>'`. It is registered automatically.
2. A game that plays skills declares them: `static plays = ['PizzaShop']`, matching the skills' `screen` in `curriculum/skills.js`. Its island cards then open it instead of showing 🚧 Soon. `npm test` fails if a skill names a screen no scene plays.
   - For a game round, BaseScene gives you:
     - `addGameHeader(skill)` (title and counter) and `setCounter(index, total, score)`;
     - `finishRound(skillId, score, total)`, which opens Results, saves the round and offers "Again".
   - `ui/RulesCard` explains a game before Go, and `ui/GameEnd` is a mini-game's last card.
3. **Text:**
   - Put it in `src/i18n/en/<feature>.json` (a new file, so it doesn't conflict) and read it with `t('<feature>.<key>', values)`.
   - Words that belong to the game's content (names, word lists, stories) go in a content pack instead.
4. **Pictures:** use `art()` / `glyph()`.
5. **Rules:** put them in `src/logic/` with unit tests, free of Phaser.
6. **Browser test:** `tag()` what a test must tap, `report()` the scene's state, and add a walkthrough under `e2e/`.
7. **A full island:** an island band with more than 10 stops is split into even pages (`pathPages` in `logic/islandPath.js`; 17 stops become 9 + 8). Big ⬅️ / ➡️ arrows at the sides turn the page (tags `island:page-back`, `island:page-on`, and a dot per page `island:page:<n>`). The island opens on the page with the next stop to play, and the arrow towards it pulses. The chest is on the last page. The island's report gives `page`, `pages`, and each skill's `page`. A walkthrough's `tap('skill:<id>')` turns to that stop's page by itself. Nothing to do when you add a game: the pages follow the number of skills.

## Add a recipe (Kitchen Cove)

1. Add `src/logic/recipes/<id>.js`: its ingredients (key, emoji, `qty`, `unit`: `whole`, `cup`, `tbsp`, `tsp`, `ml` or `g`, `piece` grams for the scale, and `kept`: `fridge` or `cupboard`), its `prep` steps, how it is cooked and served, and its `source` URL. Leave `verified: null` until a person has checked every amount against the source page.
   - Measures are Israeli metric: 1 cup = 240 ml, 1 tablespoon = 15 ml, 1 teaspoon = 5 ml (`logic/kitchen.js`).
   - `npm test` checks the recipe at every age level (every amount can be measured with that level's tools).
   - Serving (`serve.kind`): `decorate` puts `count` of one thing on the plates, `stack` builds the dish in order (a burger), and `dress` gives one big dish and a row of `choices` the child picks from freely (the smoothie's straw, cream and fruit). Each choice has a `place` on the dish (`back`, `cap`, `rim`, `top`; `DRESS_SPOTS` in `logic/kitchen.js`). The blender's `cook.pieces` are the pictures that whirl in it.
2. Add a skill to `curriculum/skills.js` with `screen: 'Kitchen'` and `recipe: '<id>'`, and its title to `i18n/<language>/curriculum.json`.
3. Add the new ingredient names, the dish and any new step lines to `content/<language>/kitchen.js`.
4. Kitchen Cove is an open island (`open: true` in `curriculum/subjects.js`): every age sees every recipe, and the child's age band sets the level (`LEVELS` in `logic/kitchen.js`).

## Add a quiz skill

1. Add the skill to `curriculum/skills.js`: `id`, `subject`, `band`, `emoji`, `generator`, `prereqs`.
2. Add its title to `i18n/en/curriculum.json` (`skills.<id>`), and its how-to line under `howTo.<generator>`.
3. Write the generator in the subject's `*Generators.js`. Read its words from the pack (`content('<pack>')`) and add the words and `say` phrases to `content/en/<pack>.js`.

---

## The DEV button and the version

A small **DEV v0.0.1** button sits in the bottom-left corner (`src/dev/DevPanel.js`, an HTML panel over the game). It shows:
- the version (from `package.json`), when the build was made, and its commit (on GitHub builds);
- **Open all levels**: every island stop is open, with no prerequisites (`devFlags.openAll`, read by `isUnlocked()` in `logic/progress.js`);
- **Unlimited time**: no daily time limit (`devFlags.unlimitedTime`, read by `timeLeft()` in `services/session.js`);
- **English / עברית**: switches the language on the spot. A signed-in child keeps it, as if a grown-up changed it in Settings.

The switches are kept in the browser (`localStorage`, key `mathplay.dev`), and the screen redraws after each change. The browser walkthroughs don't see the button unless the address has `?dev`.

**Version.** It started at 0.0.1. **Every push to main that adds or changes a feature (a game, a screen, a setting, a fix a child would notice) bumps the version:** run `npm run bump` (0.0.2 → 0.0.3 → …), which updates `package.json` and `package-lock.json`, and commit it with the feature, before pushing. Pushes that only touch tests, walkthroughs or docs don't bump it. Say the new version when you report the push. The version shows on the DEV button and at the bottom of the grown-ups' Settings page, so anyone can check which version the live site runs.

## Open every game (grown-ups' Settings)

Settings has an **Open every game** switch (`logic/openAll.js`, kept on the device in `localStorage`, key `mathplay2:open-all`; off at first). While it is on, every island stop is open whatever has been passed (`isUnlocked()` in `logic/progress.js`), and Fun Break games need no ticket (`FunBreakScene`). Turning it off brings the locks back; nothing a child played is lost. Unlike the DEV switch, it stays in production builds.

**Turning it off for production.** Build with `VITE_DEV_TOOLS=off` (for example in `.github/workflows/deploy-pages.yml`, under the Build step's `env`). Every switch then stays off and the button isn't added. To remove it for good, delete `src/dev/`, `src/i18n/en/dev.json` and `tests/devFlags.test.js`, and the lines that import `dev/` (`grep -rn "dev/" src`: `main.js`, `logic/progress.js`, `services/session.js`).

---

## Rules that keep it safe to change

- **Never edit a shared list to add something.** Scenes, languages, content packs, pictures, sounds and recordings are all found by folder.
- **No words in code.** Text goes through `t()` (UI) or a content pack (questions). `npm test` fails on a missing key.
- **No emoji drawn directly.** Use `art()` / `glyph()`.
- **Game rules stay free of Phaser** (`src/logic`, `src/curriculum`), so `npm test` covers them.
- **Scenes:**
  - Phaser reuses a scene object, so set every field fresh in `build()`.
  - Never name a field after a Phaser scene property (`this.input`, `this.time`, `this.sound`, …).
  - Navigate with `go()` / `back()` / `swap()` / `reset()`.
- **Before a PR:** `npm run lint`, `npm test`, and the walkthroughs (`npm run e2e` against a build; see README).
