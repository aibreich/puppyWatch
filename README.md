# Puppy Watch

A potty timer and activity log for new puppy owners. I built it for my boxer, Arya.

**[Open the app](https://aideneichenour.com/puppyWatch/)**

![Puppy Watch on a wide screen: a cartoon boxer asleep in a yard, 42 minutes until the next trip outside, and the day's log](docs/screenshot.png)

## What it does

- **Counts down to the next trip outside.** Tap **Log potty break** and the timer restarts, anywhere from every 30 minutes to every 4 hours.
- **Shows how things stand at a glance.** The dog naps, then watches the ball roll closer, then sits up. When time's up it brings you the leash.
- **Logs walks, meals, treats and accidents** in one tap. Undo a mistake, or open an entry to change its time or add a note.
- **Handles more than one dog.** Each has its own timer, log, coat and ears.
- **Sends an alert** when it's time, if you turn alerts on.
- **Works offline** and can be installed to a home screen.
- **Goes dark** when your device does, for the 3am trips.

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
| `script.js` | Timer, log, dogs and alerts |
| `sw.js` | Offline support |

The timer saves when it started, not how much is left, and works out the rest from the clock. That keeps it right through refreshes, sleeping phones and slowed-down background tabs.

To run it locally, serve the folder (for example `python3 -m http.server`) and open the address it prints. Opening `index.html` directly works too, but without offline support.

## Fonts

[Bagel Fat One](https://github.com/JAMO-TYPEFACE/BagelFat) and [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next), both under the SIL Open Font License. The licenses are in `fonts/`.
