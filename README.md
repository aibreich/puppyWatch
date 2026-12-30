# Puppy Watch

A potty timer and activity log for new puppy owners. I built it for my boxer, Arya.

**[Open the app](https://aideneichenour.com/puppyWatch/)**

![Puppy Watch on a wide screen: a cartoon boxer asleep in a sunny yard, 42 minutes until the next trip outside, and the day's log](docs/screenshot.png)

## What it does

- **Counts down to the next trip outside.** Tap **Log potty break** and the timer restarts, anywhere from every 30 minutes to every 4 hours.
- **Shows how things stand at a glance.** The dog naps, then watches the ball roll closer, then sits up. When time's up it brings you the leash.
- **Logs walks, meals, treats and accidents** in one tap. Undo a mistake, or open an entry to change its time or add a note.
- **Handles more than one dog.** Each has its own timer, log, coat and ears.
- **Sends an alert** when it's time, if you turn alerts on.
- **Works offline** and can be installed to a home screen.
- **Matches the time of day.** The sun rises, crosses the yard and sets when it does where you are, and the app goes dark at night for the 3am trips.

You can also pet the dog.

### Keyboard shortcuts

<kbd>P</kbd> potty, <kbd>W</kbd> walk, <kbd>M</kbd> meal, <kbd>T</kbd> treat, <kbd>A</kbd> accident. They can be switched off below the log.

## Good to know

- Everything is saved in your browser with localStorage. There is no account, server or tracking. Clearing your browser data clears the log.
- Alerts need the page to be open. Phones may hold an alert until you come back to it, because there is no server to send one.

## How it's built

Plain HTML, CSS and JavaScript, with no build step or dependencies.

| File | What's in it |
| --- | --- |
| `index.html` | The page, the dog drawing and the icons |
| `styles.css` | Layout, colors, and how the dog looks in each mood |
| `script.js` | Timer, log, dogs, alerts and the time of day |
| `zones.js` | Where each time zone is, for sunrise and sunset |
| `sw.js` | Offline support |

The timer saves when it started, not how much is left, and works out the rest from the clock. That keeps it right through refreshes, sleeping phones and slowed-down background tabs.

Sunrise and sunset are worked out on the device from its clock and time zone, using the main city in that zone. The app never asks for a location. Animations stay off if your device asks for reduced motion.

To run it locally, serve the folder (for example `python3 -m http.server`) and open the address it prints. Opening `index.html` directly works too, but without offline support.

## Fonts

[Bagel Fat One](https://github.com/JAMO-TYPEFACE/BagelFat) and [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next), both under the SIL Open Font License. The licenses are in `fonts/`.
