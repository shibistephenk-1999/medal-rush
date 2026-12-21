# Medal Rush: Track & Field Party

A 3D browser athletics party game for playing with friends. It has a full stadium with an animated, reacting crowd, a 400 m track with lane lines and numbers, sun and shadows, and 19 events. There is no build step and no server: the game is plain HTML/JS using three.js r128 from a CDN. Boxing knockouts and bowling pins are simulated with [Jolt Physics](https://github.com/jrouwe/JoltPhysics.js) (MIT), which is downloaded only when one of those events starts; if it can't load, they fall back to simpler built-in physics. The grass, track wear, drifting clouds, wind gusts, crowd team blocks and camera shake come from [FastNoiseLite](https://github.com/Auburn/FastNoiseLite) (MIT), included in `js/lib`. The athletes are realistic skinned 3D bodies made with [MakeHuman](https://static.makehumancommunity.org/) (CC0, through its Blender add-on MPFB), in `assets/models`: three builds for men and for women (sprinter, power, tall and lean), several hair styles fitted to any body, and real trainers, all retargeted onto the game's own skeleton. They are lit with physically based skin (soft light under the surface, pores) rather than cartoon shading. The women wear a bra by punkduck and lace briefs by Elvaerwyn, with hair styles by Elvaerwyn (CC BY, from the MakeHuman community packs; full credits in `assets/models/LICENSE.txt`), all recoloured in team colours; the men's running shorts are cut from the bodies' own surfaces. Hair, soft tissue, heads and forearms swing on small springs, so they move with some weight. In a private room each player can pick one of six characters (or Random); two friends who pick the same character keep the same look in different team colours. Athletes grunt and shout on jumps, throws, lifts and punches, with women's and men's voices synthesized in the browser. If the models can't load, the athletes fall back to the built-in shapes. Characters and props use toon shading, and the fireworks, podium spark fountains, confetti and punch sparks are the game's own lightweight particles.

## ▶ Play now

**[https://medal-rush.onrender.com](https://medal-rush.onrender.com)**  
Also on GitHub Pages: [shibistephenk-1999.github.io/medal-rush](https://shibistephenk-1999.github.io/medal-rush/)

## Events
| Event | Controls |
|---|---|
| **100 m Sprint** | Tap to run. Keep the rhythm needle in the **green**. Too slow drops into the low red; too fast pushes into the high red and makes you stumble. Includes on your marks / set / gun, false-start detection (first offence is a warning, the second is a DQ; a reaction under 0.100 s also counts as a false start), photo finish, and reaction times. |
| **110 m Hurdles** | Same rhythm running, plus **ACTION** to jump. Take off about 2 m before each hurdle. Clipping or crashing a hurdle knocks it over and costs speed. |
| **Long Jump** | Rhythm run-up. **Hold ACTION** near the board to raise the angle, then release at about 22°. Releasing past the board is a foul. 3 attempts; your best counts. |
| **Javelin** | Rhythm run-up. **Hold ACTION** to draw back, then release at about 36°. A throw that is too flat (under 9°) or past the line is a foul. 3 attempts. |
| **Weightlifting** | Clean & jerk with the weight rising every round: **PULL** (tap fast), **CATCH** (time ACTION in the green), **STAND** (tap fast), **JERK** (timing), **HOLD** (balance with TAP ◀ ▶ ACTION). Two misses and you are out. |
| **Triple Jump** | Long-jump run-up and take-off at about 16°, then press **ACTION** as each foot lands for the hop and the step. Good contacts keep your speed. |
| **High Jump** | Short rhythm run-up, then **ACTION** on the take-off mark. The bar rises after each round; 3 tries per height, fewest misses breaks ties. |
| **Pole Vault** | Long rhythm run-up carrying the pole, **ACTION** on the mark to plant it. Same rising-bar rules as the high jump. |
| **Shot Put** | **Mash TAP** for power, then press **ACTION** when the swinging angle needle is near 40°. |
| **Discus** | **Tap in rhythm** to spin, then **ACTION** at about 36°. Too flat or too steep lands out of the sector. |
| **Hammer Throw** | Like the discus, with a longer spin; release at about 42°. |
| **Archery** | **TAP** to draw, **ACTION** to loose while the sight sways. The wind pushes the arrow, so loose while the sight is upwind of the gold. 3 arrows. |
| **200 m** | Staggered start on the bend, then the home straight. Rhythm tapping like the 100 m. |
| **400 m** | A full lap with a stamina bar: tapping hard drains it, so stay low in the green early, then kick for home. |
| **Trap Shooting** | **TAP** calls "PULL!", **ACTION** fires as the swinging sight crosses the clay. 2 shots per clay, 2 rounds of 5. |
| **Vault** | Run in rhythm, **ACTION** on the springboard, then **hold ACTION** to tuck and flip and let go to open up and land upright. Scored on difficulty + execution, best of 2. |
| **Speed Climbing** | Everyone races up a 15 m wall at once: tap in rhythm, press **ACTION** at each yellow hold or slip back down. |
| **Bowling** | **TAP** locks your line, **ACTION** on the power meter (green = full, clean power), then steer the rolling ball with the **mouse**, **A / D** or the arrow keys (drag on a phone). 5 frames with real scoring: strikes and spares earn bonus pins. |
| **Boxing** | Everyone in one ring at once, free-for-all. Fighters walk and pick targets on their own: **TAP** jabs, hold **ACTION** to guard, and let go once your gloves glow for a **haymaker** that breaks guards and sends people flying. Knockouts and ring-outs eliminate; last one standing takes gold, last one out silver, the one before bronze. Sudden death (double damage) at 45 s, the bell at 90 s ranks whoever is left by health. A guard held for more than 3 s gets tired and lets damage through. Knocked-out fighters turn into ragdolls that crumple, pile up and drape over the ropes. |

Programmes: **Classic Games** (the original 5), **Throws Day**, **Jumps Day**, **Speed Day**, **Skills Day** and **Grand Games** (all 19, with boxing as the finale). Or pick **Custom** and tap the events you want, in the order you want to play them. Each event awards 10-8-6-5-4-3-2-1 points, and the overall champions finish on the podium.

Runners are locked in their own lanes. Every event ends with a medal ceremony on the podium (with confetti). Each device keeps leaderboards per event.

## Playing with friends
- **Same keyboard (hot-seat / split keys):** up to 4 players.
  - P1: `A` tap / `S` action (also `Space` to tap)
  - P2: `K` / `L`
  - P3: `V` / `B`
  - P4: `←` / `→`
  - Field events and weightlifting take turns. Press `Esc` (or the menu's *Bot turns: skip*) to skip CPU turns; friends' turns always play out.
- **Online private rooms:** one player clicks *Create private room* and shares the code or invite link (`?room=CODE`). Room traffic is relayed through free public MQTT brokers over secure WebSockets (HiveMQ, EMQX, shiftr.io), so it works on mobile data and strict Wi-Fi. No server is needed. Players who lock their phone or switch apps stay in the room: they reconnect and catch up to the current event when they come back.
- **Anti-cheat (online):** the host is the referee. Before a friend can play, the host checks that their game is the same version, that its code hasn't been changed while running, that no speed-hack tool has replaced the browser's clocks, and that their game clock keeps pace with real time. Anyone who fails can only watch. The checks keep running all game, and the events referee what each player reports: a runner faster than top speed, a finish time that's out of reach, or an impossible throw, jump or score is disqualified on the spot. The host can also disqualify anyone with the 🚩 button, during an event or on the results screen; results, points and the podium update for everyone.
- **Phones:** on-screen TAP / ACTION buttons appear on touch screens.
- **CPU athletes:** add 0–7 to fill the lanes, and pick how good they are on the menu (*Bots: Easy / Normal / Hard*).

## During a game
- The buttons at the top right **pause** (`P`, local games only, since a pause online would freeze everyone), **mute** (`M`, remembered) and **quit** (tap twice; the host's quit brings the whole room back to the lobby).
- *Intros: auto* plays the full TV intro for a single event and a short 4-second one in programmes longer than 6 events. Set it to *short* or *full* on the menu. Any key or tap skips an intro.
- `F3` shows the frame rate and the current graphics level.

## Graphics
*Graphics: auto* (the default) starts phones and low-memory machines on medium. If the frame rate stays under 45 fps it steps down: resolution, bloom, shadows and crowd size. A short dip, or a page in the background, doesn't count. You can also fix it at *high*, *medium* or *low* on the menu. Slow frames never put the game into slow motion: game time always matches real time.

## Run locally
```
python -m http.server 8080
```
Then open http://localhost:8080. Adding `?lowgfx` to the URL builds a lighter stadium from the start, for very weak GPUs.

## Deploy
This is a static site. GitHub Pages works (serve the repo root), and so does Render (`render.yaml` is included).
