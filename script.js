"use strict";

/* Puppy Watch
 *
 * The countdown is never "counted". Each dog has a start time, and everything on
 * screen is worked out from the clock, so throttled background tabs, sleeping
 * phones and page refreshes can't make it drift.
 */

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const STALE_AFTER = 12 * HOUR; // this late, assume the app was put down, not the dog
const SNOOZE = 10 * MIN;
const MAX_ENTRIES = 1000; // per dog

const KEYS = {
  dogs: "puppyWatch_dogs",
  current: "puppyWatch_currentDogId",
  activities: "puppyWatch_activitiesByDog",
  timers: "puppyWatch_timersByDog",
  alerts: "puppyWatch_alerts",
  shortcuts: "puppyWatch_shortcuts",
  oldDuration: "puppyWatch_timerDuration", // one shared setting in the first version
};

// The keys are what is saved, and match the first version's logs.
const TYPES = {
  "Potty Break": { label: "Potty break", many: ["potty break", "potty breaks"], icon: "potty", key: "p", potty: true },
  Walk: { label: "Walk", many: ["walk", "walks"], icon: "walk", key: "w" },
  Feeding: { label: "Meal", many: ["meal", "meals"], icon: "meal", key: "m" },
  Treat: { label: "Treat", many: ["treat", "treats"], icon: "treat", key: "t" },
  Accident: { label: "Accident", many: ["accident", "accidents"], icon: "accident", key: "a", potty: true },
};

const INTERVALS = [30, 45, 60, 90, 120, 180, 240];
const COATS = { fawn: "Fawn", brindle: "Brindle", chocolate: "Chocolate", black: "Black", golden: "Golden", grey: "Grey", white: "White" };
const PET_LINES = ["Boof.", "Wiggle wiggle.", "Again, please.", "Is that a treat?", "Left ear next."];

const $ = (id) => document.getElementById(id);

/* ---------- Saved data ---------- */

function read(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value && typeof value === "object" ? value : fallback;
  } catch {
    return fallback;
  }
}

function readText(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function writeText(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}

let state;

function load() {
  state = {
    dogs: read(KEYS.dogs, {}),
    activities: read(KEYS.activities, {}),
    timers: read(KEYS.timers, {}),
    current: readText(KEYS.current),
  };
  if (!state.dogs[state.current]) state.current = Object.keys(state.dogs)[0] || null;

  const oldMinutes = parseInt(readText(KEYS.oldDuration), 10);
  for (const [id, dog] of Object.entries(state.dogs)) {
    if (!dog.interval) dog.interval = INTERVALS.includes(oldMinutes) ? oldMinutes : 60;
    // First visit since the old version: pick up from its "last potty time" or log.
    if (!(id in state.timers)) {
      const last = lastPotty(id);
      const typed = Date.parse(dog.lastPotty);
      if (typed <= Date.now() && !(last && Date.parse(last.timestamp) >= typed)) state.timers[id] = { start: typed };
      else state.timers[id] = last ? { start: Date.parse(last.timestamp), entryId: last.id } : null;
    }
  }
}

function save() {
  const ok = [
    writeText(KEYS.dogs, JSON.stringify(state.dogs)),
    writeText(KEYS.activities, JSON.stringify(state.activities)),
    writeText(KEYS.timers, JSON.stringify(state.timers)),
    writeText(KEYS.current, state.current || ""),
  ].every(Boolean);
  if (!ok) toast("This browser isn't letting Puppy Watch save. Check that you're not in a private window.");
}

const snapshot = () => JSON.stringify(state);
function restore(shot) {
  state = JSON.parse(shot);
  save();
  render();
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const entriesFor = (id) => state.activities[id] || [];
const sortEntries = (list) => list.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

function lastPotty(id) {
  return entriesFor(id)
    .filter((e) => TYPES[e.type]?.potty && Date.parse(e.timestamp) <= Date.now())
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
}

/* ---------- Timer ---------- */

function timerFor(id, now = Date.now()) {
  const timer = state.timers[id];
  if (!timer) return { status: "idle" };
  const at = timer.pausedAt || now;
  const due = timer.snoozedTo || timer.start + state.dogs[id].interval * MIN;
  const left = due - at;
  const progress = Math.min(1, Math.max(0, (at - timer.start) / Math.max(1, due - timer.start)));
  if (timer.pausedAt) return { status: "paused", left, due, progress };
  if (left < -STALE_AFTER) return { status: "idle", stale: true };
  if (left <= 0) return { status: "due", left, due, progress: 1 };
  return { status: "running", left, due, progress };
}

function moodFor(timer) {
  if (timer.status === "paused") return "asleep";
  if (timer.status !== "running") return timer.status;
  if (timer.progress < 0.5) return "asleep";
  return timer.progress < 0.85 ? "watching" : "ready";
}

// Point the timer at the latest potty break in the log.
function followLog(id) {
  const last = lastPotty(id);
  state.timers[id] = last ? { start: Date.parse(last.timestamp), entryId: last.id } : null;
}

function togglePause() {
  const id = state.current;
  const timer = state.timers[id];
  const now = Date.now();
  if (timerFor(id).status === "idle") {
    state.timers[id] = { start: now };
  } else if (timer.pausedAt) {
    const gap = now - timer.pausedAt;
    timer.start += gap;
    if (timer.snoozedTo) timer.snoozedTo += gap;
    delete timer.pausedAt;
  } else {
    timer.pausedAt = now;
  }
  save();
  render();
}

function snooze() {
  const timer = state.timers[state.current];
  if (!timer) return;
  timer.snoozedTo = Date.now() + SNOOZE;
  timer.alerted = false;
  save();
  render();
  $("toggleBtn").focus();
}

/* ---------- Log ---------- */

function logActivity(type) {
  const id = state.current;
  if (!id) return;
  const before = snapshot();
  const entry = { id: newId(), dogId: id, dogName: state.dogs[id].name, type, timestamp: new Date().toISOString() };
  state.activities[id] = sortEntries([entry, ...entriesFor(id)]).slice(0, MAX_ENTRIES);
  if (TYPES[type].potty) followLog(id);
  save();
  render();
  if (type !== "Accident") cheer();
  toast(`${TYPES[type].label} logged at ${clock(new Date())}.`, [
    ["Undo", () => restore(before)],
    ["Change time", () => openEntry(entry.id)],
  ]);
}

let editing = null;

function openEntry(entryId) {
  const entry = entriesFor(state.current).find((e) => e.id === entryId);
  if (!entry) return;
  editing = { dogId: state.current, entryId };
  $("entryType").value = entry.type;
  $("entryTime").value = toLocalInput(new Date(entry.timestamp));
  $("entryNote").value = entry.note || "";
  $("timeError").textContent = "";
  hideToast();
  $("entryDialog").showModal();
}

function saveEntry(event) {
  event.preventDefault();
  const { dogId, entryId } = editing;
  const entry = entriesFor(dogId).find((e) => e.id === entryId);
  if (!entry) return $("entryDialog").close(); // removed in another tab
  const time = new Date($("entryTime").value);
  if (isNaN(time) || time > new Date()) {
    $("timeError").textContent = isNaN(time) ? "Pick a date and time." : "Pick a time that isn't in the future.";
    $("entryTime").focus();
    return;
  }
  const latestBefore = potKey(dogId);
  // The field only holds minutes, so leave the seconds alone unless it changed.
  if (toLocalInput(new Date(entry.timestamp)) !== $("entryTime").value) entry.timestamp = time.toISOString();
  entry.type = $("entryType").value;
  entry.note = $("entryNote").value.trim();
  sortEntries(entriesFor(dogId));
  if (potKey(dogId) !== latestBefore) followLog(dogId);
  save();
  $("entryDialog").close();
  render();
}

function deleteEntry() {
  const { dogId, entryId } = editing;
  const before = snapshot();
  const latestBefore = potKey(dogId);
  state.activities[dogId] = entriesFor(dogId).filter((e) => e.id !== entryId);
  if (potKey(dogId) !== latestBefore) followLog(dogId);
  save();
  $("entryDialog").close();
  render();
  toast("Entry deleted.", [["Undo", () => restore(before)]]);
}

// Changes only when an edit affects the latest potty break.
function potKey(dogId) {
  const last = lastPotty(dogId);
  return last ? last.id + last.timestamp : "";
}

/* ---------- Dogs ---------- */

let formDogId = null;
const isFirstRun = () => Object.keys(state.dogs).length === 0;

function openDogForm(id) {
  formDogId = id;
  const dog = id ? state.dogs[id] : {};
  $("dogFormTitle").textContent = id ? `Edit ${dog.name}` : isFirstRun() ? "Who are we watching?" : "Add a dog";
  $("dogSubmit").textContent = id ? "Save" : isFirstRun() ? "Start watching" : "Add dog";
  $("dogName").value = dog.name || "";
  $("dogBreed").value = dog.breed || "";
  $("dogAge").value = id ? ageNow(dog) : "";
  $("lastWent").value = "";
  document.querySelector(`[name=coat][value=${coatOf(dog)}]`).checked = true;
  document.querySelector(`[name=ears][value=${earsOf(dog)}]`).checked = true;
  $("nameError").textContent = "";
  $("lastWentField").hidden = !!id;
  $("extraFields").hidden = isFirstRun();
  $("dogCancel").hidden = isFirstRun();
  $("dogDelete").hidden = !id;
  $("dogDelete").textContent = "Delete";
  delete $("dogDelete").dataset.armed;

  if (isFirstRun()) {
    $("formHost").append($("dogForm"));
  } else {
    $("dogDialog").append($("dogForm"));
    hideToast();
    if (!$("dogDialog").open) $("dogDialog").showModal();
  }
}

function saveDog(event) {
  event.preventDefault();
  const name = $("dogName").value.trim();
  if (!name) {
    $("nameError").textContent = "Your dog needs a name.";
    $("dogName").focus();
    return;
  }
  const id = formDogId || newId();
  const old = state.dogs[id] || { interval: 60 };
  const age = $("dogAge").value;
  const dog = {
    ...old,
    name,
    breed: $("dogBreed").value.trim(),
    coat: document.querySelector("[name=coat]:checked").value,
    ears: document.querySelector("[name=ears]:checked").value,
  };
  if (age !== String(ageNow(old))) {
    dog.age = age;
    dog.ageSetAt = Date.now();
  }
  state.dogs[id] = dog;
  if (!formDogId) {
    state.timers[id] = null;
    const ago = $("lastWent").value;
    if (ago !== "") {
      const when = Date.now() - ago * MIN;
      state.activities[id] = [{ id: newId(), dogId: id, dogName: name, type: "Potty Break", timestamp: new Date(when).toISOString() }];
      followLog(id);
    }
  }
  state.current = id;
  save();
  closeDogForm();
  render();
}

function deleteDog() {
  const button = $("dogDelete");
  const dog = state.dogs[formDogId];
  if (!dog) return closeDogForm();
  if (!button.dataset.armed) {
    button.dataset.armed = "yes";
    button.textContent = `Yes, delete ${dog.name} and their log`;
    return;
  }
  const before = snapshot();
  delete state.dogs[formDogId];
  delete state.activities[formDogId];
  delete state.timers[formDogId];
  state.current = Object.keys(state.dogs)[0] || null;
  save();
  closeDogForm();
  render();
  toast(`${dog.name} was deleted.`, [["Undo", () => restore(before)]]);
}

function closeDogForm() {
  if ($("dogDialog").open) $("dogDialog").close();
  renderDogLook();
}

function selectDog(id) {
  state.current = id;
  save();
  render();
}

const coatOf = (dog) => (dog?.coat in COATS ? dog.coat : "fawn");
const earsOf = (dog) => (dog?.ears === "pointy" ? "pointy" : "floppy");

// Ages are saved in months, so keep them growing.
function ageNow(dog) {
  if (!dog.age) return dog.age === 0 ? 0 : "";
  const since = dog.ageSetAt ? Math.floor((Date.now() - dog.ageSetAt) / (30.44 * 24 * HOUR)) : 0;
  return Number(dog.age) + since;
}

/* ---------- Time of day ---------- */

// The clock and time zone come from the device, and zones.js says roughly where
// that zone is, so sunrise and sunset are close without asking for a location.
function placeFromZone(now) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const known = window.ZONES?.[zone];
  if (known) return { lat: known[0], lon: known[1] };
  // Unlisted zone: guess the longitude from its winter offset, and the hemisphere from daylight saving.
  const january = -new Date(now.getFullYear(), 0, 1).getTimezoneOffset();
  const july = -new Date(now.getFullYear(), 6, 1).getTimezoneOffset();
  return { lat: Math.sign(july - january) * 40, lon: Math.min(january, july) / 4 };
}

// The standard sunrise equation. Good to a few minutes, which is plenty for a cartoon.
function sunTimes(now, { lat, lon }) {
  const rad = Math.PI / 180;
  const DAY = 24 * HOUR;
  const J2000 = Date.UTC(2000, 0, 1, 12);
  const noon = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12) - 0;
  const n = Math.round((noon - J2000) / DAY + lon / 360) - lon / 360;
  const M = (357.5291 + 0.98560028 * n) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad);
  const L = (M + C + 282.9372) % 360;
  const transit = J2000 + (n + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad)) * DAY;
  const tilt = Math.asin(Math.sin(L * rad) * Math.sin(23.44 * rad));
  const cos = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(tilt)) / (Math.cos(lat * rad) * Math.cos(tilt));
  // Clamping gives polar places all day or all night.
  const half = (Math.acos(Math.max(-1, Math.min(1, cos))) / (2 * Math.PI)) * DAY;
  return { rise: transit - half, set: transit + half };
}

function skyAt(now) {
  const { rise, set } = sunTimes(now, placeFromZone(now));
  const t = now.getTime();
  const sun = set > rise ? (t - rise) / (set - rise) : -1; // 0 at sunrise, 1 at sunset
  let name = "night";
  if (set - rise >= 24 * HOUR - MIN) name = "day";
  else if (set - rise < MIN) name = "night";
  else if (t > rise - 40 * MIN && t < rise + 60 * MIN) name = "dawn";
  else if (t > set - 60 * MIN && t < set + 40 * MIN) name = "dusk";
  else if (t > rise && t < set) name = "day";
  return { name, sun };
}

const SKY_TOPS = { dawn: "#ffc2cf", day: "#a9cbff", dusk: "#b6a3f7", night: "#2b2357" };
const prefersDark = matchMedia("(prefers-color-scheme: dark)");

function renderSky() {
  const { name, sun } = skyAt(new Date());
  const p = Math.max(-0.15, Math.min(1.15, sun));
  document.body.dataset.sky = name;
  // The log goes dark at night, and whenever the device asks for dark.
  document.documentElement.dataset.theme = name === "night" || prefersDark.matches ? "dark" : "light";
  document.body.style.setProperty("--sun-x", p.toFixed(3));
  const height = Math.sin(p * Math.PI);
  document.body.style.setProperty("--sun-y", (Math.sign(height) * Math.abs(height) ** 0.7).toFixed(3)); // clears the fence sooner
  $("themeColor").content = SKY_TOPS[name];
}

/* ---------- Drawing the page ---------- */

function setText(id, text) {
  if ($(id).textContent !== text) $(id).textContent = text;
}

function make(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function icon(name) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  const use = document.createElementNS(NS, "use");
  use.setAttribute("href", `#i-${name}`);
  svg.setAttribute("aria-hidden", "true");
  svg.append(use);
  return svg;
}

function render() {
  const first = isFirstRun();
  document.body.dataset.firstRun = first;
  $("actions").hidden = first;
  $("controls").hidden = first;
  $("log").hidden = first;
  $("panelTitle").hidden = first;
  if (first) openDogForm(null);
  else if ($("formHost").contains($("dogForm"))) $("dogDialog").append($("dogForm"));

  renderDogs();
  renderDogLook();
  renderLog();
  renderAlerts();
  if (!first) $("intervalSelect").value = state.dogs[state.current].interval;
  tick();
}

function renderDogs() {
  const focused = document.activeElement?.dataset?.dog;
  $("dogs").replaceChildren(
    ...Object.entries(state.dogs).map(([id, dog]) => {
      const current = id === state.current;
      const button = make("button", { type: "button", className: "dog-tab" }, dog.name);
      button.dataset.dog = id;
      if (current) {
        button.setAttribute("aria-current", "true");
        button.setAttribute("aria-label", `${dog.name}, edit details`);
        button.append(icon("edit"));
      }
      button.addEventListener("click", () => (current ? openDogForm(id) : selectDog(id)));
      return button;
    }),
    ...(isFirstRun() ? [] : [addDogButton()])
  );
  if (focused) document.querySelector(`[data-dog="${CSS.escape(focused)}"]`)?.focus();
}

function addDogButton() {
  const button = make("button", { type: "button", className: "dog-tab dog-add" }, "Add dog");
  button.addEventListener("click", () => openDogForm(null));
  return button;
}

function renderDogLook(preview) {
  const dog = preview || state.dogs[state.current];
  document.body.dataset.coat = coatOf(dog);
  document.body.dataset.ears = earsOf(dog);
  $("tagLetter").textContent = [...(dog?.name || "")][0]?.toUpperCase() || "";
  $("petBtn").setAttribute("aria-label", dog?.name ? `Pet ${dog.name}` : "Pet the dog");
}

function renderLog() {
  const list = entriesFor(state.current);
  if (!list.length) {
    $("log").replaceChildren(make("p", { className: "empty" }, "Nothing logged yet. Tap a button after each trip outside, walk or meal and it shows up here."));
    return;
  }
  const days = new Map();
  for (const entry of list) {
    const day = new Date(entry.timestamp).toDateString();
    days.set(day, [...(days.get(day) || []), entry]);
  }
  $("log").replaceChildren(
    ...[...days].map(([day, entries]) =>
      make("section", { className: "day" },
        make("h3", {}, dayName(new Date(day))),
        make("p", { className: "tally" }, tally(entries)),
        make("ul", {}, ...entries.map(entryRow))
      )
    )
  );
}

function entryRow(entry) {
  const type = TYPES[entry.type] || { label: entry.type, icon: "walk" };
  const time = clock(new Date(entry.timestamp));
  const words = make("span", { className: "what" }, type.label);
  if (entry.note) words.append(make("span", { className: "note" }, entry.note));
  const button = make("button", { type: "button", className: "entry" }, icon(type.icon), words, make("time", { dateTime: entry.timestamp }, time), icon("edit"));
  button.dataset.kind = type.icon;
  button.setAttribute("aria-label", `${type.label}, ${time}${entry.note ? `, ${entry.note}` : ""}. Edit`);
  button.addEventListener("click", () => openEntry(entry.id));
  return make("li", {}, button);
}

function tally(entries) {
  const parts = Object.entries(TYPES)
    .map(([key, type]) => [entries.filter((e) => e.type === key).length, type.many])
    .filter(([n]) => n)
    .map(([n, [one, many]]) => `${n} ${n === 1 ? one : many}`);
  return parts.join(", ");
}

// Runs every second, and only touches what changes with time.
function tick() {
  renderSky();
  checkAlerts();
  const id = state.current;
  const dog = state.dogs[id];
  const timer = dog ? timerFor(id) : { status: "idle" };
  const mood = moodFor(timer);
  document.body.dataset.mood = mood;

  if (!dog) {
    setText("moodLine", "Hi there!");
    drawCountdown([]);
    setText("details", "Puppy Watch keeps track of when your puppy last went out, and tells you when it's time again.");
  } else {
    const last = lastPotty(id);
    const ago = last ? `Last went ${agoText(Date.now() - Date.parse(last.timestamp))}.` : "";
    setText("moodLine", {
      idle: `${dog.name} is ready`,
      asleep: timer.status === "paused" ? "Timer paused" : `${dog.name} is good for now`,
      watching: `${dog.name} is doing fine`,
      ready: `${dog.name} will need out soon`,
      due: `${dog.name} needs to go out`,
    }[mood]);
    if (timer.status === "idle") {
      drawCountdown([]);
      setText("details", `${ago} Log a potty break to start the countdown.`.trim());
    } else if (timer.status === "due") {
      drawCountdown(-timer.left < MIN ? [["Now", ""]] : [...duration(-timer.left), ["", "late"]]);
      setText("details", `Due at ${clock(new Date(timer.due))}. ${ago}`.trim());
    } else if (timer.status === "paused") {
      drawCountdown(timer.left > 0 ? duration(timer.left, true) : [["Now", ""]]);
      setText("details", `The countdown picks up here when you resume. ${ago}`.trim());
    } else {
      drawCountdown(duration(timer.left, true));
      setText("details", `Next trip at ${clock(new Date(timer.due))}. ${ago}`.trim());
    }
    setText("toggleBtn", { idle: "Start timer", paused: "Resume" }[timer.status] || "Pause");
    $("toggleBtn").hidden = timer.status === "due";
    $("snoozeBtn").hidden = timer.status !== "due";
  }

  const progress = timer.progress || 0;
  $("ball").style.setProperty("--p", progress);
  $("track").setAttribute("aria-valuenow", Math.round(progress * 100));
  $("track").setAttribute("aria-valuetext", $("countdown").textContent || "Not running");
  // Eyes follow the ball in from the left, then down to the paws.
  const watching = timer.status === "running";
  $("pupils").style.transform = watching ? `translate(${-4 + progress * 2}px, ${1 + progress * 4}px)` : "";

  document.querySelectorAll(".dog-tab[data-dog]").forEach((tab) => {
    if (state.dogs[tab.dataset.dog]) tab.classList.toggle("is-due", timerFor(tab.dataset.dog).status === "due");
  });
}

function drawCountdown(parts) {
  const key = parts.flat().join(" ").trim();
  if ($("countdown").dataset.key === key) return;
  $("countdown").dataset.key = key;
  $("countdown").replaceChildren(...parts.flatMap(([n, unit], i) => [
    ...(i ? [" "] : []),
    ...(n ? [make("b", {}, n)] : []),
    ...(unit ? [make("span", {}, n ? ` ${unit}` : unit)] : []),
  ]));
}

/* ---------- Words for times ---------- */

// Countdowns round up, so "1 min" never means "already late".
function duration(ms, roundUp) {
  if (roundUp && ms < MIN) return [[String(Math.max(1, Math.ceil(ms / 1000))), "sec"]];
  const total = roundUp ? Math.ceil(ms / MIN) : Math.floor(ms / MIN);
  const h = Math.floor(total / 60);
  const m = total % 60;
  const parts = [];
  if (h) parts.push([String(h), "hr"]);
  if (m || !h) parts.push([String(m), "min"]);
  return parts;
}

function agoText(ms) {
  if (ms < MIN) return "just now";
  const days = Math.floor(ms / (24 * HOUR));
  if (days) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return `${duration(ms).flat().join(" ")} ago`;
}

const clock = (date) => date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function dayName(date) {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
}

function toLocalInput(date) {
  return new Date(date - date.getTimezoneOffset() * MIN).toISOString().slice(0, 16);
}

/* ---------- Alerts ---------- */

const canNotify = "Notification" in window;
const alertsOn = () => readText(KEYS.alerts) === "on" && canNotify && Notification.permission === "granted";

function renderAlerts() {
  $("alertsBtn").hidden = !canNotify || isFirstRun();
  $("alertsBtn").setAttribute("aria-pressed", alertsOn());
  setText("alertsLabel", alertsOn() ? "Alerts on" : "Turn on alerts");
}

async function toggleAlerts() {
  if (alertsOn()) {
    writeText(KEYS.alerts, "off");
    toast("Alerts are off.");
  } else if ((await Notification.requestPermission()) === "granted") {
    writeText(KEYS.alerts, "on");
    squeak();
    toast("Alerts are on. Keep Puppy Watch open in a tab. Phones may hold an alert until you come back to it.");
  } else {
    toast("Notifications are blocked for this site. Allow them in your browser's site settings, then try again.");
  }
  renderAlerts();
}

function checkAlerts() {
  for (const [id, dog] of Object.entries(state.dogs)) {
    const timer = state.timers[id];
    if (!timer || timer.alerted || timerFor(id).status !== "due") continue;
    timer.alerted = true;
    save();
    $("announce").textContent = `${dog.name} needs to go out.`;
    if (alertsOn()) {
      squeak();
      notify(dog, id);
    }
  }
}

async function notify(dog, id) {
  const options = { body: "Time for a potty break.", icon: "icons/icon-192.png", tag: `potty-${id}` };
  try {
    // Android only allows notifications through the service worker.
    const worker = await navigator.serviceWorker?.getRegistration();
    if (worker) await worker.showNotification(`${dog.name} needs to go out`, options);
    else new Notification(`${dog.name} needs to go out`, options);
  } catch {
    // The page itself still shows that it's time.
  }
}

// A squeaky toy: two quick chirps, up then down.
let audio;
function squeak() {
  try {
    audio = audio || new AudioContext();
    audio.resume();
    [0, 0.22].forEach((delay) => {
      const t = audio.currentTime + delay;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.type = "triangle";
      tone.frequency.setValueAtTime(900, t);
      tone.frequency.exponentialRampToValueAtTime(1900, t + 0.07);
      tone.frequency.exponentialRampToValueAtTime(1100, t + 0.17);
      volume.gain.setValueAtTime(0.0001, t);
      volume.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      tone.connect(volume).connect(audio.destination);
      tone.start(t);
      tone.stop(t + 0.2);
    });
  } catch {
    // No sound available.
  }
}

/* ---------- Reactions ---------- */

let cheerTimer;
let bubbleTimer;
let petCount = 0;

function cheer() {
  clearTimeout(cheerTimer);
  $("petBtn").classList.remove("is-happy");
  void $("petBtn").offsetWidth; // restart the animation
  $("petBtn").classList.add("is-happy");
  cheerTimer = setTimeout(() => $("petBtn").classList.remove("is-happy"), 1600);
}

function pet() {
  cheer();
  $("bubble").textContent = PET_LINES[petCount++ % PET_LINES.length];
  $("bubble").classList.add("show");
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => $("bubble").classList.remove("show"), 1600);
}

let toastTimer;

function toast(message, actions = []) {
  $("toastText").textContent = message;
  $("toastActions").replaceChildren(
    ...actions.map(([label, run]) => {
      const button = make("button", { type: "button" }, label);
      button.addEventListener("click", () => { hideToast(); run(); });
      return button;
    })
  );
  $("toast").hidden = false;
  startToastTimer();
}

function startToastTimer() {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    // Don't take the buttons away while someone is using them.
    if ($("toast").matches(":hover, :focus-within")) startToastTimer();
    else hideToast();
  }, 8000);
}

function hideToast() {
  clearTimeout(toastTimer);
  $("toast").hidden = true;
}

/* ---------- Start up ---------- */

const shortcutsOn = () => readText(KEYS.shortcuts) !== "off";

function onKey(event) {
  if (!shortcutsOn() || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (isFirstRun() || document.querySelector("dialog[open]") || event.target.closest("input, select, textarea")) return;
  const match = Object.entries(TYPES).find(([, type]) => type.key === event.key.toLowerCase());
  if (match) logActivity(match[0]);
}

function buildOptions() {
  $("intervalSelect").append(...INTERVALS.map((m) => new Option(duration(m * MIN).flat().join(" "), m)));
  $("entryType").append(...Object.entries(TYPES).map(([key, type]) => new Option(type.label, key)));
  $("swatches").append(...Object.entries(COATS).map(([value, label]) => {
    const swatch = make("span", { className: "swatch" });
    swatch.dataset.coat = value;
    return make("label", { title: label }, make("input", { type: "radio", name: "coat", value }), swatch, make("span", { className: "sr" }, label));
  }));
}

function init() {
  buildOptions();
  load();
  render();

  document.querySelectorAll("[data-log]").forEach((b) => b.addEventListener("click", () => logActivity(b.dataset.log)));
  $("toggleBtn").addEventListener("click", togglePause);
  $("snoozeBtn").addEventListener("click", snooze);
  $("alertsBtn").addEventListener("click", toggleAlerts);
  $("petBtn").addEventListener("click", pet);
  $("intervalSelect").addEventListener("change", (e) => {
    state.dogs[state.current].interval = Number(e.target.value);
    const timer = state.timers[state.current];
    if (timer) {
      delete timer.snoozedTo;
      timer.alerted = false;
    }
    save();
    tick();
  });

  $("dogForm").addEventListener("submit", saveDog);
  $("dogForm").addEventListener("input", () => renderDogLook({
    name: $("dogName").value.trim(),
    coat: document.querySelector("[name=coat]:checked").value,
    ears: document.querySelector("[name=ears]:checked").value,
  }));
  $("dogCancel").addEventListener("click", closeDogForm);
  $("dogDelete").addEventListener("click", deleteDog);
  $("dogDialog").addEventListener("close", () => renderDogLook());

  $("entryForm").addEventListener("submit", saveEntry);
  $("entryCancel").addEventListener("click", () => $("entryDialog").close());
  $("entryDelete").addEventListener("click", deleteEntry);

  $("keysToggle").checked = shortcutsOn();
  $("keysHelp").hidden = !shortcutsOn();
  $("keysToggle").addEventListener("change", (e) => {
    writeText(KEYS.shortcuts, e.target.checked ? "on" : "off");
    $("keysHelp").hidden = !e.target.checked;
  });
  document.addEventListener("keydown", onKey);
  prefersDark.addEventListener("change", renderSky);

  setInterval(tick, 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });
  // Keep two open tabs in agreement.
  window.addEventListener("storage", (e) => {
    if (e.key === null || Object.values(KEYS).includes(e.key)) { load(); render(); }
  });

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

init();
