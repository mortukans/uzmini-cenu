# Uzmini Cenu → a game. Developer brief

**Read this first.** It is written so you can hand it to a person *or* paste it whole into an AI coding agent working in the existing repo. Everything it refers to is in this zip.

**Live design (interactive, always the newest version):** https://claude.ai/artifact/3xxDvXUL2ku4R7V7G7JiAK
Every screen is clickable there (Play button): the reels spin, the lever pulls, the keypad types, tabs switch.

---

## 1. Your role and the task

You are a senior React Native / Expo engineer joining an app that **already works**. Uzmini Cenu ("Guess the Price") shows a real SS.com listing (flat, house, car…) and the player guesses the asking price. It has a 5-round **daily challenge**, 10-round **free play** per category, **streak**, **duels** with friends, a **leaderboard**, profiles and three languages (LV default, RU, EN).

**The task: turn this app into a game.** Same data, same rules, same backend: a completely new look, a new way to enter the guess, and a light progression layer that makes people come back. The owner's words: *"fun, unique, Apple-award-worthy, bright, lots of Lottie animation."*

Concept name: **"Tirgus" (the market).**
- Home is a market stall: striped awning, today's 5 mystery price tags swinging on a clothesline.
- You enter the guess on a **slot machine** ("Cenu automāts") and pull a lever to lock it in.
- The answer is **stamped** on. The daily result **prints like a till receipt**.
- Score colours are **price-gun stickers** you collect in an album.

**Definition of done:** every screen in `screens/` is built pixel-faithfully, in light and dark, in LV/RU/EN, at 60 fps, with the animations and haptics in `03-MOTION-AND-HAPTICS.md`. All existing features still work.

---

## 2. Hard rules (do not break these)

1. **Do not change the scoring, the data or the backend contract.** Points are still 0–1000 per round from the relative error. The current curve is `round(1000 · e^(−0.08 · errorPct))`. Confirm it matches your code; if the code differs, **the code wins**, and update the "How is it scored?" table to match.
2. **Score colour follows the error, never the points.** Green ≤ 10 %, yellow ≤ 25 %, red > 25 %. Never colour alone: every sticker also carries ✓ / – / ✕.
3. **Daily challenge has no Hint and no Skip** (free play and streak only). This was true before and stays true; see screen `02c`.
4. **The round screen has no swipe-back.** You leave only with ✕, so a photo swipe can't drop you out mid-round. Keep it.
5. **Text comes from the content files**, in 3 languages. New strings are in `copy/new-strings.json`. Lay out for the **longest** string (usually RU or LV), never the English one. Nothing may clip at 390 pt width.
6. **Touch targets ≥ 44 pt.** Body text ≥ 11 pt. Contrast ≥ 4.5 : 1 (the token colours already pass).
7. **Respect Reduce Motion:** replace movement with short cross-fades. Respect the user's Haptics toggle.
8. **60 fps on a mid-range Android.** Use Reanimated worklets for everything that moves; no JS-thread animation loops.

---

## 3. What is in this zip

| Folder / file | What it is |
|---|---|
| `00-START-HERE.md` | This brief. |
| `01-SCREENS.md` | Every screen: layout, components, states, behaviour, which existing feature it maps to. **Your main build spec.** |
| `02-GAME-SYSTEMS.md` | New game layer: XP, levels, combo, streak tiers, hint tokens, sticker album, duel record. Formulas and data you need to store. |
| `03-MOTION-AND-HAPTICS.md` | Every animation and haptic, with timings and easing, and which Lottie to use where. |
| `screens/` | PNG of every screen at 1× (390 pt wide), light and `dark-*`. `00-design-system.png` is the visual style sheet. |
| `tokens/tokens.json` | All colours (light + dark), type scale, spacing, radii, borders, shadows, motion values. |
| `tokens/theme.ts` | The same tokens as a drop-in TypeScript theme + `useTheme()` hook + `band(errorPct)` helper. |
| `lottie/` | 18 Lottie JSON animations (vector only: no images, no expressions) + `preview.html`. Open it in a browser to see them all. |
| `icons/` | 28 SVGs: tab icons, UI icons (`currentColor`), stickers, logo, mascot, category illustrations, app-icon artwork + `app-icon-1024.png`. |
| `fonts/` | Unbounded 900, Onest 400/500/700, JetBrains Mono 500/700 (static TTF, SIL OFL licences included). |
| `copy/new-strings.json` | Every new UI string in LV / EN / RU, keyed. RU and EN need a native proofread before release. |
| `design-source/` | The design files behind the live canvas (HTML). Open them as text when you need an exact value (a size, a colour, a rotation). They are reference, not code to ship. |

---

## 4. The look in one paragraph

Sunny yellow ground (`#FFD534`) with a faint dot grid, and everything is a **sticker**: white or colour fills, a 2.5 pt ink outline (`#17132E`), and a **hard offset shadow with no blur** (4 pt down-right; 6 pt on hero cards). Pressing a button pushes it into its shadow (translate 3,3; shadow → 1 pt; 80 ms; light haptic). Things are slightly **tilted** (−2° … +2°), as if stuck on by hand. Display type is **Unbounded Black** (prices, scores, titles, primary buttons); body is **Onest**; numbers that tick (timers, receipt, XP) are **JetBrains Mono**. Accent colours: blue `#2F4BFF` = action, pink `#FF3D7F` = you / the machine, and the three score colours. Each category has its own "world" colour on the round screen (Auto sky `#8FD3FF`, Flats pink `#FF9EBB`, Houses mint `#7FE3C0`). **Dark mode ("night market")** swaps only the neutrals (`bg #14112B`, `paper #231F47`…); accents stay identical.

**Implementation note on the shadow:** do **not** use `shadow*` props or `elevation`, because they blur. Draw a sibling `View` filled with `line` colour behind the element, offset by the shadow amount. Make one `<StickerCard>` / `<StickerButton>` primitive for this and use it everywhere.

---

## 5. The two signature interactions (build these first)

### 5.1 Cenu automāts: the slot-machine guess input (round screen, `02`)
- A pink cabinet with a marquee ("CENU AUTOMĀTS" + blinking bulbs) and a window of **6 digit reels**: hundred-thousands … units, with a gap after the thousands. Leading zeros are dimmed to 22 % opacity. A `€` sits at the end.
- **Each reel is one digit.** Tap the top half → +1, bottom half → −1 (wraps 9↔0). **Drag** a reel vertically to spin it with momentum, snapping to a digit (spring: damping 14, stiffness 220). Each digit change = selection haptic + a soft tick sound if sound exists.
- Show the neighbouring digits above and below, faded by a top/bottom shade, so it reads as a drum.
- **The lever is the submit button.** Disabled (45 % opacity, no touch) while the value is 0. Once a price is set it does a small "beckon" wiggle every ~2.4 s. Pulling it (tap, or drag down) plays `lottie/lever-pull.json`. On frame 8 the guess is locked: heavy haptic, reels flash, then navigate to Reveal.
- **Keypad fallback:** the "Cipari" button (free play) or "Ievadīt ar cipariem" (daily) opens a bottom sheet (`02b`) with a mini read-out of the 6 reels, a 3×4 keypad (1–9, 000, 0, ⌫), "Notīrīt" and **"Iegriezt automātā"**. Closing the sheet spins the reels to the typed value (stagger 60 ms per reel, left to right). The original app's rule was "the number pad must stay large and thumb-reachable", and this sheet is that pad. **Remember the player's last choice:** if they used the keypad last round, open it automatically next round.
- **Accessibility:** each reel exposes `adjustable` with increment/decrement actions ("Palielināt tūkstošus"); the reel group announces the full value ("3 200 €"); the lever's label is "Uzmini!".
- **Open item:** 6 reels max out at 999 999 €. In the Houses category show **7 reels** (millions). The cabinet is wide enough if reels drop to 40 pt for that category, or auto-add the 7th reel when the 6th rolls past 9. Pick one and tell the owner.

### 5.2 The reveal stamp (`03`)
- The price tag flips in (rotateX −88° → 12° → 0°, 700 ms). The actual price is big, left-aligned.
- The **score stamp slams** onto the top-right corner: `lottie/stamp-good|ok|bad.json`, with the score number as a **native Text on top** that counts up from 0 over 900 ms. Heavy haptic on contact (frame 12).
- The verdict word ("TUVU!", "GANDRĪZ", "GARĀM", "TRĀPĪTS!") pops in at 1 s. The range bar dot slides to the guess position (log scale).
- Green results also fire `lottie/confetti-stickers.json` full-width. The mascot reacts (`birka-happy|meh|oops.json`). An XP chip shows "+90 XP · ×2".

---

## 6. Screen list (full detail in `01-SCREENS.md`)

| # | Screen | Status vs. today |
|---|---|---|
| 01 | Home: market stall | **Rebuilt.** The Streak / Duel / Room tiles are removed from Home (owner's decision). |
| 02 / 02b / 02c | Round: slot machine / keypad sheet / daily variant | **Rebuilt.** New input. |
| 03 | Reveal: the stamp | Restyled + XP chip + photo strip |
| 04 | Daily result: the receipt | Restyled (share text unchanged) |
| 05 | Session summary | Restyled + bias meter + XP bar |
| 06 | Streak | Restyled + tiers (see 02-GAME-SYSTEMS) |
| 07 | Onboarding (4 slides) | Restyled, same flow |
| 08 | Leaderboard | Restyled + podium |
| 09 | Profile | Restyled + level card + Dark mode toggle |
| 10 | Friends | Restyled |
| 11 | Sticker album | **New** |
| 12 | Duel invite + result | Restyled + head-to-head record |
| 13 / 14 / 15 | Listing review / How is it scored? / Pick a username (sheets) | Restyled |

**Open item for the owner, flag it early:** with the Streak tile gone from Home, **nothing links to streak mode any more**. Duels are still reachable from the Friends tab. Ask the owner where Streak should live (options: a long-press on a stall, a toggle on the stall cards, or the Daily tab). Do not delete the mode.

---

## 7. Suggested build order (milestones)

1. **Foundation (≈ 2–3 days):** fonts, `theme.ts`, light/dark switch (Profile toggle; default light), `StickerCard`, `StickerButton`, `Chip`, `Pill`, `BottomSheet`, `TabBar`, hard-shadow primitive, press feedback + haptics helper, Lottie wrapper that honours Reduce Motion.
2. **Core loop (≈ 5–7 days):** Round (reels, lever, keypad sheet, daily/free variants) → Reveal (stamp, count-up, confetti) → Daily result receipt → Session summary. The game should already feel finished after this.
3. **Home + navigation (≈ 2–3 days):** awning, clothesline tags (5 tags reflect today's progress: blank `?` → sticker colour once played), arcade button, stall grid → free play per category.
4. **Game layer (≈ 3–4 days):** XP/levels, combo, hint tokens, streak tiers, sticker album, unlock toasts (see `02-GAME-SYSTEMS.md`). Needs small backend/storage additions. Agree them with the owner first.
5. **Everything else (≈ 3–4 days):** Onboarding, Leaderboard, Profile, Friends, Duel, the three sheets, dark-mode QA, RU/LV string QA, Reduce Motion pass, Android pass.

---

## 8. Acceptance checklist

- [ ] Every screen matches its PNG at 390 pt width (±2 pt), light and dark.
- [ ] Longest RU and LV strings fit on every screen at 390 pt and at iPhone SE width (375 pt) without clipping.
- [ ] Reels: tap, drag-spin and keypad all produce the same value; VoiceOver/TalkBack can set a price with adjustable actions.
- [ ] Lever disabled at 0; pull plays the Lottie and locks on frame 8; double-pulls are ignored.
- [ ] Daily round shows no Hint/Skip. Free play and streak show the counts.
- [ ] Score colour = error band in all places (stamp, stickers, receipt, summary, review).
- [ ] All Lottie files play at 60 fps; Reduce Motion shows the last frame or a fade instead.
- [ ] Haptics follow `03-MOTION-AND-HAPTICS.md` and stop when the Haptics toggle is off.
- [ ] No swipe-back on the round screen.
- [ ] Existing deep links (`/d/<n>`, `/r/<code>`, duel push) still land on the right screens.

---

## 9. Questions to settle with the owner (do not guess)

1. Where does **Streak** mode live now that it's off Home? (see §6)
2. **7th reel for Houses**: which of the two options in §5.1?
3. **Game layer storage**: XP, level, sticker unlocks, combo and hint tokens. On device only, or synced to the account? (Recommended: synced, if the backend allows it, so progress survives reinstall.)
4. The **mascot Birka** was removed from Home and the round screen at the owner's request. It still appears on Reveal, Friends (empty state), Onboarding and in the Lottie set. Confirm whether to keep it there.
5. Sticker list: `02-GAME-SYSTEMS.md` proposes 24. The owner may want to rename or replace some.
6. Sounds: the design assumes optional, very short UI sounds (reel tick, lever clunk, stamp thud, receipt print). Should they exist, and default on or off?

When anything is unclear: **the live canvas is the source of truth for visuals; the existing code is the source of truth for rules and data.**
