# GitGP × NFS Unbound

[**Play GitNFS**](https://gitnfs.vercel.app) · [Original GitGP](https://github.com/handotdev/git-gp) · [Hosting guide](docs/hosting.md)

Your GitHub contribution calendar becomes a street circuit. Enter a username or choose **Race demo track** to try the game without a GitHub account.

Redesigned and rebuilt by [TheShipar](https://shipar.vercel.app) from the original game by [handotdev](https://github.com/handotdev). This independent fan project is unaffiliated with EA or Criterion Games.

## Before and after

Both builds ran the demo circuit in Chrome at 1366 × 768. The driving captures show the same point on the race clock, 5.167 seconds after launch. Click any screenshot for the full image.

| Original [3d59932](https://github.com/handotdev/git-gp/commit/3d59932) | GitNFS |
| --- | --- |
| ![Original centered start form](docs/comparison/before-home.jpg) | ![Mode selector and live chase camera](docs/comparison/after-home.jpg) |
| ![Original solo drive and horizontal calendar](docs/comparison/before-race.jpg) | ![Eight-car race, nitro gauge and city minimap](docs/comparison/after-race.jpg) |
| ![Original personal best and calendar](docs/comparison/before-finish.jpg) | ![Finish camera, placement and replay controls](docs/comparison/after-finish.jpg) |

## Choose a race

- **Solo** lets you learn a circuit and chase your best time.
- **Street race** puts seven AI rivals on the grid. Draft, drift and use nitro to overtake. A nitro knockout takes a car out for five seconds.
- **Online** lets you invite a friend. Live rooms depend on a WebSocket connection. Use a challenge link if the room is unavailable.

The desktop menu runs a demo driver with a mouse-controlled camera. Small screens use a prerecorded preview.

## New racing features

### Drift and corner exits

Hold **Shift** or **M** while steering into a bend. Even a short slide adds nitro to the tank beside the speedometer. For a stronger exit, watch the corner cue and release drift as the meter turns lime. A clean release launches you onto the straight.

| Drift smoke through a left turn | Perfect exit and acceleration |
| --- | --- |
| ![Drift smoke through a left turn](docs/features/drift.jpg) | ![Perfect exit and acceleration](docs/features/exit.jpg) |

### Nitro and Perfect Nitro

1. Stay on the throttle and tap **Space**. The gauge drains as you accelerate. A full tank gives up to **10 seconds** of boost.
2. Release Space and tap it again **1.2 to 2.5 seconds** after ignition. Watch for the timing cue on the same gauge.
3. Finish a perfect burn to earn **35% of a tank** back. Miss the window and normal nitro keeps running.

Braking or drifting cuts the boost. A wall scrape alone leaves it running.

| Standard nitro with blue trails | Perfect Nitro with gold trails |
| --- | --- |
| ![Standard nitro with blue trails](docs/features/nitro.jpg) | ![Perfect Nitro with gold trails](docs/features/perfect.jpg) |

### Seven AI rivals and knockdowns

In **Street race**, seven drivers look for open passing lanes, drift through corners and use nitro. Check the live standings for position changes and hold **B** to see who is closing in.

A driver using nitro can knock down another car by hitting it with enough closing speed. The game checks who drove into whom, so getting rear-ended while boosting doesn’t earn a knockdown. The same rule applies to you and the AI. A slow-motion camera follows the impact, and the wrecked car respawns after **five seconds**.

| Chasing seven AI rivals | Nitro knockdown from behind |
| --- | --- |
| ![Chasing seven AI rivals](docs/features/rivals.jpg) | ![Nitro knockdown from behind](docs/features/knockdown.jpg) |

| Getting wrecked by a rival | Checking the pack in the rearview mirror |
| --- | --- |
| ![Getting wrecked by a rival](docs/features/wreck.jpg) | ![Checking the pack in the rearview mirror](docs/features/mirror.jpg) |

### 3D minimap

The road edges, buildings and cars share one perspective camera. It looks ahead into turns while the yellow arrow follows your car’s heading. Use the bright route to spot the next bend and the checkered flag to find the finish. When rivals bunch up, their colored markers spread apart and thin lines point back to their positions.

![Minimap showing the road, city blocks, rival markers and yellow player arrow](docs/features/map.jpg)

### Drift smoke, sound and cameras

- **Tire smoke** rolls off each rear wheel. Your car gets painted red clouds with turquoise highlights, while rivals leave neutral smoke.
- **Engine audio** blends recorded engine, exhaust and gear sounds as you accelerate and shift. See the [recording credits](public/credits.txt).
- **Race cameras** switch with **V**. At the finish, the camera sweeps around the slowing car as your time and position appear. Choose **Replay** to watch the run again.

| Painted tire smoke and streak milestone | Cockpit view through a bend |
| --- | --- |
| ![Painted tire smoke and streak milestone](docs/features/camera.jpg) | ![Cockpit view through a bend](docs/features/cockpit.jpg) |

| Finish camera at the line | Race results and replay controls |
| --- | --- |
| ![Finish camera at the line](docs/features/finish.jpg) | ![Race results and replay controls](docs/comparison/after-finish.jpg) |

## Start the game

Use Node.js 22.18+ with npm and a WebGL 2 browser. From this folder run

```sh
npm start
```

Open [localhost:4267](http://127.0.0.1:4267). The first start installs locked dependencies, builds the game and starts one HTTP and WebSocket server. Later starts can run offline. For development use `npm ci` and `npm run dev`.

Enter a GitHub username or paste a profile or repository link, then choose **Race**. You can also open a track directly at `/username`. Your contribution calendar appears as the racing line starts to draw. The menu in the top right opens **Race a friend**, **How to drive** and **Settings**.

Choose **Race demo track** for a 5.31 km sprint with 23 turns. A 40-day streak lights up the first sector. The 37-day break becomes a 445 m bridge. Watch for the right-left combination after the crossing. Or open the [demo ghost](http://127.0.0.1:4267/?example=1), [18-second film](http://127.0.0.1:4267/?reel=1), [night cut](http://127.0.0.1:4267/?reel=1&night=1) or [uncut replay](http://127.0.0.1:4267/?film=1).

## Drive

| Action | Keyboard |
| --- | --- |
| Accelerate, brake, steer | W S A D or arrows |
| Reverse | Release the throttle and hold ↓ or S through a stop |
| Drift | Hold Shift or M while steering |
| Nitro | Space, then tap again in the timing window for perfect nitro |
| Restart once racing | R |
| Pause, year map, photo mode | Esc or P, G, F |
| Change camera, hold for rear view, switch light | V, B, N |

Hold the throttle during the five red lights. The wait varies each race. Restarting returns you to the grid for a fresh countdown. The lights turn green as the clock starts. Both drivers in a live room get the same signal.

The mirror opens automatically in reverse. To look behind while racing, hold B, the left bumper on a gamepad, or the turn sign on the screen. On the starting grid you can back up 36 m to the hatched apron. To return to a checkpoint, choose **Pause → Race tools → Recover car**.

When a recorded lap is available, its ghost appears by default. Toggle **Show ghost car** in the pause menu to hide it and keep the timing comparison. This browser remembers your choice.

Look for 100 m and 50 m boards before the tighter turns. When the turn sign goes red, brake toward the speed shown. The car loses grip if you enter too fast. A graze scrubs speed while a hard angled impact rotates the car. Countersteer to leave the wall. Time trials set a bronze, silver and gold time for each calendar. On the demo aim for 1:30.000, 1:21.500 and 1:16.000.

On touchscreens the car accelerates automatically. Slide one thumb between the arrows while the other moves from Brake to Drift. On a standard gamepad steer with the left stick, use RT and LT for throttle and brake, and A to drift. Settings include reduced motion, auto-throttle and graphics quality.

**Race data** compares monthly splits. Pick a point on the plot to watch or practice 420 m against your previous line. Practice leaves the result intact. Choose **Share** to download a PNG or share the poster through a compatible app. **Post on X** opens the composer directly with your caption and track link. Paste the copied poster into your post. If clipboard access is blocked, attach the downloaded PNG. **Make clip** cuts a personal 18-second film, with a share link and local video export on compatible browsers.

## Race a friend

Each GitHub username gets a fresh track and an open record at **midnight UTC**. The route uses the last 365 completed days of activity. Each new date changes how the road winds around the blocks, even on a quiet week.

You race alone until someone claims **Today's record**. A first or faster lap earns the **New record** badge. Choose **Claim record** and sign in with GitHub to publish your username, time and verified ghost. Everyone races the same course for the rest of that UTC day. A faster claim replaces the ghost. A tie keeps the first winner.

Choose **Not now** to keep the run local. You can still choose **Publish record** from the results menu before midnight UTC. If the day ends while you drive or sign in, you keep the lap locally. **Race again** loads the new track. [OAuth setup](docs/hosting.md#world-records) is required to publish from a self-hosted installation.

- **Share → Share link** copies the short track URL for a solo GitHub race. Friends follow the current record there. For Home & Away, imports and the demo, the same button copies a self-contained challenge. Use **Save replay** to keep the exact recording.
- **Home & Away** scores both years by combined time. Exchange links after each player completes both legs. **Live room** starts both cars together and switches to challenge links on disconnect.

The calendar owner and the record holder can be different people. Anyone with a link or replay file can read its calendars and inputs. GitHub verifies the account publishing a record. The server replays the inputs to check the finish time. Automated inputs are possible.

## Course generation

Each week offers several possible streets. A dynamic program scores the smooth path through ten weeks at a time, accounting for the position of active days, corner radius, direction and the shores of open bays. It commits five weeks of the route before planning again. Local changes can reshape a sector while the other parts of the city stay familiar.

New courses use generator version 2. Version 1 links keep their original roads. Personal bests are separate by course version. The game also remembers how the pedals and tires worked when each replay was recorded, including races saved before reverse was available.

## Build and verify

```sh
npm test
npm run build
```

The game works with only public GitHub profile data by default. For the supported GraphQL source, use a dedicated public-only token on the server. [Setup and hosting](docs/hosting.md) covers credentials, JSON imports and live-room limits. See [original test report](TESTS.md), [vehicle and capture tools](docs/films.md), [progress log](PROGRESS.md) and [third-party notices](public/credits.txt).
