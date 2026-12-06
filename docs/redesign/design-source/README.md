# Design source

These are the files behind the live design canvas:
https://claude.ai/artifact/3xxDvXUL2ku4R7V7G7JiAK

They are HTML templates for the design tool, not app code, and they will not render on their own if you double-click them. Open them in an editor when you need an exact value: a size, a colour, a rotation, a timing or a piece of copy. Inline `style="…"` holds the real numbers; `@keyframes` in each file's `<style>` block shows the prototype motion (the spec in 03-MOTION-AND-HAPTICS.md is authoritative).

| File | Screen |
|---|---|
| Main.dc.html | 01 Home |
| Round.dc.html | 02 Round (tweaks: mode free/daily, pad, category, dark) |
| RoundKeypad.dc.html / RoundDaily.dc.html | 02b / 02c (they mount Round with props) |
| Reveal.dc.html | 03 Reveal (tweak: outcome) |
| Result.dc.html | 04 Daily result |
| Summary.dc.html | 05 Session summary |
| Streak.dc.html | 06 Streak |
| Onboarding.dc.html | 07 Onboarding |
| Leaderboard.dc.html | 08 Leaderboard |
| Profile.dc.html | 09 Profile |
| Friends.dc.html | 10 Friends |
| Album.dc.html | 11 Sticker album |
| Duel.dc.html | 12 Duel |
| Review.dc.html / Info.dc.html / Username.dc.html | 13 / 14 / 15 sheets |
| Dark*.dc.html | the dark variants (they mount the light screens with dark=true) |
| System.dc.html | design system sheet |
| canvas.json | the canvas layout |
