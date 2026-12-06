# 03 · Motion and haptics

**Stack:** `react-native-reanimated` (already in the app), `react-native-gesture-handler`, `lottie-react-native`, `expo-haptics`, `react-native-svg`. Everything runs on the UI thread.

**Reduce Motion** (`AccessibilityInfo.isReduceMotionEnabled`): replace every movement below with a 150 ms opacity cross-fade. Lottie shows its last frame (one-shots) or frame 0 (loops). Count-ups jump to the final value.

**Haptics toggle** (Profile → Vibrācija) gates every haptic call. Wrap `expo-haptics` in one helper.

## Principles
- **Hang:** tags hang from strings and swing with a damped spring. Optionally tilt ±4° with the gyroscope on Home.
- **Stamp:** results slam in (scale 3 → 0.92 → 1, 450 ms) with a heavy haptic on contact. Never just fade a score in.
- **Stick:** stickers peel on with overshoot (scale 0 → 1.2 → 1, rotate −50° → 8° → 0), 400 ms, 180 ms stagger, a soft haptic each.
- **Print:** the receipt feeds out in 16 stepped lines over 1.4 s.
- **Press:** every sticker button: translate (3, 3) and shadow → 1 pt, 80 ms, light haptic.

## Lottie files (`lottie/`, open `preview.html` to see them)
| File | Size (pt) | Length | Loop | Where |
|---|---|---|---|---|
| `lever-pull.json` | 120 × 320 | 0.70 s | no | Round: lever pull. **Lock the guess on frame 8.** Size the view so the base lines up with the cabinet side. |
| `stamp-good.json` / `-ok` / `-bad` | 280 × 280 | 1.0 s | no | Reveal: score stamp. Impact on frame 12. Put the score `Text` on top and count it up from frame 11. |
| `sticker-good.json` / `-ok` / `-bad` | 96 × 96 | 0.6 s | no | Receipt rows, round pips, Home tags, unlock toasts. |
| `confetti-stickers.json` | 390 × 520 | 1.8 s | no | Reveal (green), level-up, new record. Full-width overlay, `pointerEvents="none"`. |
| `streak-spark.json` / `-flame` / `-inferno` | 220 × 260 | 0.8 s | yes | Streak screen and the Home streak pill (small). |
| `logo-drop-swing.json` | 360 × 380 | 3.0 s | no | Splash + onboarding slide 1. |
| `birka-idle.json` | 240 × 300 | 3.0 s | yes | Friends empty state. |
| `birka-think.json` | 240 × 300 | 2.0 s | yes | Spare (loading states). |
| `birka-happy.json` / `-meh` / `-oops` | 240 × 300 | 1.5–2.0 s | no | Reveal mascot by band. Hold the last frame. |
| `tab-select-blob.json` | 120 × 80 | 0.5 s | no | Tab bar selection (or a Reanimated spring, your call). |

All are shape layers only (no images, expressions or effects), 60 fps. Colours come from the tokens. If you need a recolour for dark mode, use `colorFilters` in lottie-react-native rather than duplicating files.

## Screen-by-screen timeline

### Home
| What | Motion | Haptic |
|---|---|---|
| Price tags on the clothesline | rotate ±9°, sine, period 2.2 / 2.45 / 2.7 / 2.95 / 3.2 s, each with a different phase | none |
| Neon sign | brief flicker every 4 s (rotate −4° → −1° → −6° → −4°, 160 ms) | none |
| Countdown colons | blink 1 s, step | none |
| Arcade button press | translateY 6, base shadow 8 → 2, 80 ms | medium |
| Stall cards | press: translate 3,3, rotation → 0 | light |
| Coming back after a daily round | the played tag flips (rotateY 180°, 400 ms), sticker peels on | soft |

### Round (02 / 02c)
| What | Motion | Haptic |
|---|---|---|
| Screen enter | photo card drops from −40 pt with a spring and a tilt to −1.5°; cabinet slides up 30 pt, 60 ms later | none |
| Current pip | scale 1 ↔ 1.15, 1.2 s loop | none |
| Marquee bulbs | alternate on/off, 0.8 s, step | none |
| Reel step (tap) | translateY by one digit, spring overshoot (cubic-bezier .3, 1.6, .5, 1), 320 ms | selection |
| Reel drag | follows the finger, flings with momentum, snaps (spring damping 14 / stiffness 220) | selection per digit passed |
| Lever "beckon" (value > 0) | rotate 0 → −12° → 8° → −4° → 0 within the last 20 % of a 2.4 s loop | none |
| Lever pull | `lever-pull.json`; on frame 8: lock the guess, flash the reel window white (100 ms), the bulbs all on | heavy on frame 8 |
| Keypad sheet | spring up; on close, the reels spin to the new value, left to right, 60 ms stagger | light on close |
| Hint used | price band fades in behind the reels (200 ms), the coin pill counts down by 1 | soft |

### Reveal (03)
| t (ms) | What | Haptic |
|---|---|---|
| 0 | tag card flips in: rotateX −88° → 12° → 0°, 700 ms | none |
| 550 | stamp Lottie; score Text counts up 0 → N over 900 ms (ease-out cubic) | heavy at impact |
| 700 | range dot slides from the middle to the guess, 800 ms | none |
| 1000 | verdict word pops (translateY 14 → 0, fade), 400 ms | none |
| 1100 | mascot row and XP chip rise in | success (green) / warning (red) |
| 500 | green only: confetti overlay | none |

### Daily result (04)
Receipt translateY −78 % → 0 in 16 steps over 1.4 s (a light tick haptic every 4 steps), then the 5 stickers peel on, 180 ms apart, starting at 1.3 s.

### Summary (05)
Rows rise in (translateY 16 → 0, fade), 90 ms stagger. The bias bar and XP bar grow from 0 (800 / 1000 ms).

### Streak (06)
Flame loops by tier; the background colour cross-fades 400 ms on tier change; at tier 3 the "Pēdējais minējums" card shakes ±2 pt every 350 ms. Streak lost: the flame desaturates to grey (300 ms), error haptic.

### Leaderboard (08)
Podium bars grow from the bottom (#1 first, then #2 +150 ms, #3 +300 ms). Rows slide in (70 ms stagger). Your pinned row settles from +60 pt with an overshoot after 600 ms.

### Duel (12)
Avatars fly in from ±220 pt with a −20°/+20° tilt, 500 ms spring; "VS" bangs in at 450 ms (scale 0 → 1.3 → 1, rotate to −6°), heavy haptic. Winner: their avatar hops (translateY −10 pt loop) and confetti plays.

### Sheets (13–15, 02b)
Spring up from 100 %; backdrop fades to the scrim colour in 250 ms.

### Album (11)
Collected stickers peel on, 70 ms stagger. The level disc gently rocks ±6° and scales to 1.08 in a 3 s loop.

## Haptic map (expo-haptics)
| Name | Call |
|---|---|
| light | `impactAsync(Light)` |
| medium | `impactAsync(Medium)` |
| heavy | `impactAsync(Heavy)` |
| selection | `selectionAsync()` |
| soft | `impactAsync(Soft)` (iOS 13+; falls back to Light) |
| success / warning / error | `notificationAsync(...)` |
