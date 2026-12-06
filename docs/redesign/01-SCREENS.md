# 01 · Screens

Each section names the PNG in `screens/`, the design file in `design-source/`, and the existing feature it replaces. Sizes are in pt at a 390 × 844 design frame. Colour and type names refer to `tokens/tokens.json`. Copy keys refer to `copy/new-strings.json`, and existing keys stay as they are.

Common pieces used everywhere:
- **StickerCard / StickerButton**: fill, 2.5 pt `line` outline, hard shadow (lg = 4 pt; sm = 2–3 pt on small parts), press = translate 3,3 + shadow 1 pt, 80 ms, light haptic.
- **Tab bar** (Home, Daily, Friends, Profile): floating ink pill 64 pt tall, inset 18 pt from the sides and 26 pt from the bottom, radius 24. The selected tab is a yellow rounded block behind icon + label, which bounces in (`lottie/tab-select-blob.json`, or a Reanimated spring). Icons are in `icons/tab-*.svg`.
- **Sheets**: radius 30 top corners, a grab handle, the screen behind dimmed with `scrim`. Spring up (damping 20, stiffness 260).
- **Dot grid background** on full screens: 1.5 pt dots, 18 pt spacing, colour `dots`.

---

## 01 · Home: market stall
`screens/01-home.png`, `dark-01-home.png` · `design-source/Main.dc.html` · replaces the current Home.

Top to bottom:
1. **HUD (44 pt):** level ring (44 pt circle with a conic progress ring in blue showing XP to the next level, and the level number on a pink disc) → taps open Profile. Username (Onest 700 14) over the title ("Kaulētājs", 12, mute). On the right, two pills: **streak days** (flame icon + number) and **hint tokens** (coin icon + number).
2. **Awning:** full-bleed, 40 pt of pink/white vertical stripes (39 pt each) with a row of 10 scallops underneath (20 pt deep), outlined in ink. Purely decorative; it stays still.
3. **Shop window (the daily challenge):** a white StickerCard hanging under the awning (no top border; shadow 6 pt; bottom radius 28).
   - Tilted ink sign "DIENAS TIRGUS #340" (yellow text; it buzzes like a neon sign every 4 s). Right: "Nākamais pēc" + countdown in mono (`HH:MM:SS`, colons blink).
   - **Clothesline** (a sagging ink curve with nail dots at both ends) with **5 hanging price tags**, one per daily round. Each tag swings on its own period (2.2–3.2 s, ±9°).
     - Not played: tags are white / sky / pink / mint / white with a "?" (the PNG shows this state).
     - **Played rounds:** the tag turns the score-band colour and shows ✓ / – / ✕ (the same stickers as the receipt). Daily finished → all five show their stickers, and the button becomes "Skatīt rezultātu" → screen 04.
     - Daily in progress → button "Turpināt".
   - **Arcade button "SPĒLĒT ▶"**: blue, 66 pt tall, 3 pt ink outline, a solid ink "base" 8 pt below it and a glossy highlight strip. Press sinks 6 pt. Opens the daily round (02c).
   - Line under it: "5 kārtas · bez laika · viens mēģinājums".
4. **"Izvēlies stendu" (free play):** a 2 × 2 grid of stall cards (104 pt tall, radius 22, slight alternate tilts). Each has the category colour, an illustration top-right (`icons/stall-*.svg`), the name (Unbounded 16) and "rekords N" (best streak in that category, mono). Tap → free play, 10 rounds, in that category.
5. Tab bar.

Removed from Home on purpose: the Streak / Duel / Room tiles and the live ticker. See the open item in 00-START-HERE §6.

---

## 02 · Round: slot machine (free play / streak)
`screens/02-round-slot-machine.png`, `dark-02-round.png` · `design-source/Round.dc.html` (tweak `mode=free`) · replaces the round screen.

- **Background:** the category's world colour (Auto `#8FD3FF`, Flats `#FF9EBB`, Houses `#7FE3C0`; "All" uses the listing's category). Dark mode: `bg`.
- **Header:** ✕ in a 44 pt round sticker button (no swipe-back!). Centre: **round pips**, 10 small ones in free play (15 pt): done = the band colour, current = white with an ink ring that pulses, future = dashed. Right: running score pill (mono) with a tilted pink **combo badge "×2"** when a combo is active (see 02-GAME-SYSTEMS).
- **Photo card:** 250 pt tall, radius 24, tilted −1.5°, shadow 5 pt, with a strip of yellow "tape" across the top edge. It is the existing swipeable carousel: page dots bottom-left (current = yellow pill), "Avots: ss" bottom-right. **Hint-reward badge** top-right: coin + "+5", the same meaning as today's "+5" badge. Photos vary wildly in aspect and brightness, so use `cover` and keep the dots and source tag on their own dark/white pills so they stay readable.
- **Title ribbon:** an ink label with yellow Unbounded text ("BMW 525 · Daugavpils"), tilted +2°, overlapping the photo's bottom edge by 16 pt.
- **Attribute chips:** a single scrolling row of white pills (existing data).
- **Cenu automāts:** see 00-START-HERE §5.1. Cabinet 326 pt wide, pink, 3 pt outline, shadow 6 pt, radius 26/26/18/18. Marquee 28 pt (ink, 4 bulbs each side alternating at 0.8 s). Reel window 126 pt tall, white, 3 pt outline, radius 14. Reels 44 pt wide, digits Unbounded 34 / line-height 40. A pink pointer triangle on the left edge marks the pay-line. **Lever** to the right of the cabinet: red ball (38 pt) on a lilac stick, attached to a deep-pink base on the cabinet side, with a yellow "VELC!" tag below it.
- **Lifeline row (free play / streak only):** three StickerButtons: **Padoms (n)** (spends a hint token, see 02-GAME-SYSTEMS), **Izlaist (n)** (existing skip), **Cipari** (opens 02b).
- States: value 0 → lever disabled; hint used → the hint range appears as a pale band behind the reels with the label "Diapazons: 2 000–4 500 €"; photos loading → shimmer on the photo card; photos missing → existing fallback.

## 02b · Keypad sheet
`screens/02b-round-keypad.png`, `dark-02b-keypad.png` · `design-source/Round.dc.html` (tweak `pad=true`).
"Ievadi cenu" + "Notīrīt" link. A pink read-out of 6 white digit boxes (the same grouping as the reels, leading zeros dimmed) + €. Keypad 3 × 4 (keys 54 pt tall, `soft` fill, Unbounded 22): 1–9, 000, 0, ⌫. Primary button **"Iegriezt automātā"** closes the sheet and spins the reels to the value. Swiping the sheet down does the same.

## 02c · Round: daily challenge
`screens/02c-round-daily.png` · `design-source/RoundDaily.dc.html`.
Same as 02, but: 5 bigger pips (24 pt; the current one shows its number), **no Padoms / Izlaist**, and a single full-width **"Ievadīt ar cipariem"** button instead of the lifeline row.

---

## 03 · Reveal: the stamp
`screens/03-reveal.png`, `dark-03-reveal.png` · `design-source/Reveal.dc.html` (tweak `outcome` = perfect/good/ok/bad).
- Header: ✕ · "2. kārta no 5" · running total (mono).
- **Price tag card** (white, radius 14/26/26/14, a yellow tag hole top-left): label "PRASA", the actual price (Unbounded 44, left-aligned), and the verdict stamp word in the band text colour, tilted −3°. The **score stamp** (104 pt disc, band fill) overlaps the top-right corner; the number counts up.
- Rows: "Tavs minējums" / "Garām par" (percent in the band text colour).
- **Range bar** (log scale, the existing min/max labels): an ink triangle marks the real price, a band-coloured dot slides to the guess.
- **Mascot row:** Birka (Lottie mood by band) + a speech bubble with a band-specific line (existing quips or `reveal.quip.*`) + an XP chip ("+90 XP · ×2").
- **Photo strip:** 3 thumbnails (84 pt): two photos + "+N foto" (tap → screen 13).
- Description quote (italic) + attribute chips + "Avots: ss".
- Buttons: "Atvērt sludinājumu" (secondary) · **"Nākamais"** (primary). On the last round the primary becomes "Rezultāts".

## 04 · Daily result: the receipt
`screens/04-daily-result.png`, `dark-04-daily-result.png` · `design-source/Result.dc.html`.
- Header: ✕ · "Uzmini Cenu #340" · "?" (opens 14).
- An ink "printer slot" bar; the **receipt** feeds out from under it (16 stepped lines over 1.4 s, a tick per line) with zig-zag torn edges top and bottom and a hard drop shadow. Mono type throughout.
- Receipt content: "DIENAS IZAICINĀJUMS" + date; 5 rows (number, title, real price · your guess, points, band sticker; each row → screen 13); dashed rule; **KOPĀ 2 481 / 5 000** (Unbounded 30); "Šodien: N. vieta" / "Draugi: N. vieta"; a decorative barcode; the footer line with the share URL (use the real domain from the existing share code).
- Stickers peel onto the rows one by one after printing (`lottie/sticker-*.json`, 180 ms stagger).
- Footer: "Nākamais pēc HH:MM:SS" · "Līderu tabula →"; buttons **Kopēt** (copies the existing share text) and **Dalīties** (system share sheet, existing text).

## 05 · Session summary (free play / streak end)
`screens/05-session-summary.png` · `design-source/Summary.dc.html`.
Total (Unbounded 52) / max; "Vidēji N punkti kārtā". **Bias meter**: the average signed error across the session ("Tu pārvērtē par 17 %"), as a bar from "par zemu" to "par augstu" with the centre marked. **Level row:** level disc + title + "+420 XP" + an XP bar that fills. "Tavi sludinājumi" list (thumbnail, title, real · guess, a band-coloured points pill, "Vairs nav pieejams" when the listing is gone); rows → 13. Buttons "Uz sākumu" · **"Spēlēt vēlreiz"**. Streak variant: replace the total with the streak count and best.

## 06 · Streak
`screens/06-streak.png` · `design-source/Streak.dc.html` (tweaks: `streak`, `over`).
A big flame (Lottie `streak-spark|flame|inferno.json` by tier) with the count on it. The background warms with the tier. Three tier cards (1–4 Dzirksts ±25 %, 5–9 Liesma ±20 %, 10+ Ugunsgrēks ±15 %); the active one is ink/yellow and tilted. A "Pēdējais minējums" card shows the last error against the current allowed margin. At tier 3 that card shakes slightly (danger). Streak over: the flame turns grey, "Sērija pārtrūka", the best streak, "Vēl vienu sēriju". The tier margins are a **proposal**; the existing streak margin rule wins if it differs (see 02-GAME-SYSTEMS).

## 07 · Onboarding (4 slides)
`screens/07-onboarding.png` · `design-source/Onboarding.dc.html` (tweak `slide` 1–4).
Same 4 slides and flow as today. Each slide has its own background colour (yellow, sky, pink, mint). Slide 1: the logo tag drops in on a string and swings (`lottie/logo-drop-swing.json`), title, line, language picker LV/RU/EN. Slide 2: Photo → Guess → Points diagram (cards pulse in turn) + 3 numbered steps. Slide 3: daily + duel as two tilted cards. Slide 4: Apple / Google buttons, "Izmēģināt 3 kārtas", "Bez reģistrācijas." "Izlaist" top-right. Animated page dots.

## 08 · Leaderboard
`screens/08-leaderboard.png` · `design-source/Leaderboard.dc.html`.
Segmented control Diena / Nedēļa / Visu laiku (ink thumb). Scope chips Globāli / Draugi (pink when selected). **Podium** for the top 3 (bars grow up, staggered; #1 is ink with yellow text). Ranked list 4…n (rank, avatar disc, name, score in mono), rows slide in. Your own row is pinned at the bottom in blue and "settles" into place after load.

## 09 · Profile
`screens/09-profile.png` (1166 pt tall, scrolls) · `design-source/Profile.dc.html`.
Identity card: avatar, username, "Piesaistīts: Apple", edit button; the **level bar** (level · title · XP / next) and "Uzlīmju albums: 6 no 24 →" (opens 11). Stats: daily challenges in a row, hint tokens, best streak per category. Settings: language LV/RU/EN, Vibrācija (haptics), **Tumšais režīms** (new; light by default; optionally a "System" option), Atkārtot ievadu. Legal links, Iziet, **Dzēst kontu** (bad-text colour). Tab bar.

## 10 · Friends
`screens/10-friends.png` · `design-source/Friends.dc.html` (tweak `hasUsername`).
Without a username: two waving tags + the existing explanation + "Izvēlēties lietotājvārdu" (opens 15). With one: "Tavs lietotājvārds", a pink **Izveidot istabu** card with the KODS field + "Pievienoties", search field, Ielūgumi (accept / decline), Aktīvie dueļi (status pills: Notiek / Gaida / Tavs gājiens / Beidzies), a friends row (tap a friend → duel invite).

## 11 · Sticker album (new)
`screens/11-sticker-album.png` · `design-source/Album.dc.html`.
Ink level card: level disc (it gently pulses), title, "Vēl N XP līdz N. līmenim", an XP bar with the four title milestones underneath. "Savāktās uzlīmes 6 / 24" and a 3-column grid. Collected stickers are coloured with a shadow (peel-in on open); locked ones are dashed outlines with "?" and show how to get them. Tap a sticker → a small sheet with its big version, the date earned and a share button. The full list is in 02-GAME-SYSTEMS.

## 12 · Duel invite + result
`screens/12-duel.png` · `design-source/Duel.dc.html` (tweak `view` = invite/result).
Invite (pink background): the two avatars fly in from the sides, a "VS" badge bangs in between, "liga_riga izaicina tevi!", rule chips (5 kārtas · 30 s katra · Visas kategorijas), a **head-to-head card** ("Jūsu dueļi 3 : 2", "Uzvarētājam +200 XP"), buttons Spēlēt / Vēlāk / Noraidīt. Result (mint background): "Tu uzvarēji!" (or "Tu zaudēji" / "Neizšķirts"), both totals, a per-round mirrored bar chart (the winner's bar is green), Kopīgot / **Revanšs**. The playing screen is the round screen (02) with the existing per-round timer and opponent score in the header.

## 13 · Listing review sheet
`screens/13-listing-review.png` · `design-source/Review.dc.html`. Opens over the receipt or summary. Photo with the score stamp, title, chips, PRASA vs TAVS MINĒJUMS (dashed), "Garām par N %", the listing status line (existing), "Atvērt sludinājumu", "Aizvērt".

## 14 · How is it scored?
`screens/14-how-scoring-works.png` · `design-source/Info.dc.html`. Explanation text, the **error → points table as bars** (bar colour = band), the colour legend with stickers, "Krāsa atkarīga no kļūdas, ne no punktiem.", the daily reset rule, "Aizvērt". Generate the table numbers from the real scoring function so it can never drift.

## 15 · Pick a username
`screens/15-pick-username.png` · `design-source/Username.dc.html`. Explanation, three benefit bullets, a field with live validation (3–16 characters, a–z 0–9 _; "Brīvs!" / an error in the band text colours, with an availability check against the backend), "Spēle zina tikai šo vārdu un šo ierīci.", **Saglabāt**, then "vai atjauno esošu kontu" with Apple / Google.
