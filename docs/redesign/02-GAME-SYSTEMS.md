# 02 · Game systems

These turn the app from "a quiz" into "a game". **None of them change scoring.** They only add rewards on top. Everything here is a proposal with concrete numbers so you can build it. The owner can tune the numbers later, so keep them in one config file (`gameConfig.ts`).

## Data to store per player
| Field | Type | Notes |
|---|---|---|
| `xp` | int | lifetime XP |
| `level` | int | derived from `xp`; store it or compute it |
| `hintTokens` | int | starts at 3 |
| `stickers` | `{id, earnedAt}[]` | unlocked album stickers |
| `bestStreak` | per category | already exists |
| `dailyRun` | int | daily challenges in a row (already shown on Profile) |
| `inputPreference` | `'reels' \| 'keypad'` | remembers the last input used (see 00 §5.1) |
| `theme` | `'light' \| 'dark' \| 'system'` | default `light` |
| `duelRecord` | per opponent `{wins, losses}` | for the head-to-head card |

Recommended: sync to the account where one exists, with a local cache. Confirm with the owner.

## XP
`xp = max(5, round(points / 15)) × comboMultiplier`, given per round in every mode.
Examples: 675 pts on a ×2 combo → 45 × 2 = **+90 XP** (what Reveal shows). 1000 pts on ×3 → 67 × 3 = +201. 186 pts → +12. 0 pts → +5 (you still get something for playing).
Bonuses: finishing the daily challenge **+50**; winning a duel **+200** (shown on the duel invite); a new best streak **+100**.

## Levels and titles
XP needed to go from level *n* to *n+1* = `500 + 250 × (n − 1)` (level 7 → 8 needs 2 000, as on the screens).
Titles: levels 1–4 **Skatītājs** · 5–9 **Kaulētājs** · 10–19 **Tirgus vilks** · 20+ **Cenu orākuls**.
On level-up: full-screen moment (confetti + the level disc pops in with its new number + title, heavy haptic, 1.6 s, tap to dismiss), then back to where you were.

## Combo (green streak inside a session)
- `comboMultiplier` = 1 + the number of consecutive **green** (≤ 10 %) rounds before this one, capped at 3.
- It only applies if this round is green too; a yellow or red round pays ×1 and resets the combo.
- The round header shows the multiplier you'll get ("×2") when it's above 1. Reveal shows it in the XP chip.
- The combo resets at the end of the session. Daily, free play and streak each count separately.

## Hint tokens ("Padoms")
- Free play and streak only. Start with 3; earn +1 for every green round and +1 for finishing the daily challenge. Hold at most 9.
- The existing "+5" badge on a listing (hint reward) keeps its current meaning. Award its tokens as today.
- **Using a hint** costs 1 token and shows a price band behind the reels: real price × [0.6 … 1.6], rounded to 2 significant figures ("Diapazons: 2 000–4 500 €"). The round's points are then capped at 700. (Proposal; skip the cap if the owner prefers.)
- "Izlaist (n)" is the existing skip with its existing count.

## Streak tiers (proposal; the existing margin rule wins if it differs)
| Streak | Tier | Allowed error to continue | Flame Lottie |
|---|---|---|---|
| 1–4 | Dzirksts | ±25 % | `streak-spark.json` |
| 5–9 | Liesma | ±20 % | `streak-flame.json` |
| 10+ | Ugunsgrēks | ±15 % | `streak-inferno.json` |
If today's streak mode uses a single fixed margin, keep that margin for every tier and use the tiers only as the visual escalation.

## Sticker album (24)
Unlock → a toast slides down from the top (the sticker peels on, light haptic): "Jauna uzlīme: Acs kā lāzers". The album badge in Profile shows a dot until it's opened.

| # | id | Name (LV) | How to earn |
|---|---|---|---|
| 1 | `bullseye` | Acs kā lāzers | A guess with 0 % error (exact) |
| 2 | `combo5` | Kombo | 5 green rounds in a row |
| 3 | `week` | Nedēļa | 7 daily challenges in a row |
| 4 | `strongDay` | Stiprā diena | 4 000+ in a daily challenge |
| 5 | `inferno` | Ugunsgrēks | Streak of 10 |
| 6 | `flatsPro` | Purvciema eksperts | 10 flats within 10 % |
| 7 | `duelist` | Duelants | Win 5 duels |
| 8 | `month` | Mēnesis | 30 daily challenges in a row |
| 9 | `perfectDay` | Ideālā diena | 5 000 / 5 000 in a daily challenge |
| 10 | `carsPro` | Auto čalis | 10 cars within 10 % |
| 11 | `housesPro` | Mājas sajūta | 10 houses within 10 % |
| 12 | `first` | Pirmais solis | Finish the first round |
| 13 | `hundred` | Simtnieks | Play 100 rounds |
| 14 | `thousandRounds` | Tirgus veterāns | Play 1 000 rounds |
| 15 | `millionaire` | Miljonārs | Guess a listing priced over 1 000 000 € within 10 % |
| 16 | `bargain` | Lētais gals | Guess a listing under 500 € within 10 % |
| 17 | `nightOwl` | Nakts pūce | Play the daily between 00:00 and 01:00 |
| 18 | `earlyBird` | Agrais putns | Finish the daily before 07:00 |
| 19 | `noHints` | Bez padomiem | A free-play session of 10 with no hints and 6 000+ |
| 20 | `comeback` | Atgriešanās | A green round straight after a red one, 5 times |
| 21 | `social` | Kompānija | Add 3 friends |
| 22 | `revenge` | Revanšs | Win a rematch |
| 23 | `level10` | Tirgus vilks | Reach level 10 |
| 24 | `oracle` | Cenu orākuls | Reach level 20 |

Sticker art: a coloured disc, rounded square or tag shape (see `screens/11-sticker-album.png`) with a short Unbounded mark ("0 %", "×5", "7", "4k+", "m²", "VS"…). Draw them in code from a small table (shape, fill, mark), not as images.

## Clothesline tags on Home
5 tags = today's 5 daily rounds. Not played → coloured blank with "?". Played → that round's band colour + its sticker icon, with a small "peel" animation when you come back to Home after the round.
