# SEDS - App Build Prompt

Copy everything inside the block below into an AI builder / coding agent.

---

Build a production-quality, demo-ready web app called **SEDS - Silent Emergency
Detection System + Offline Emergency Mesh**.

SEDS protects a person by detecting a real emergency automatically - without the
victim pressing any button - and then sending a live alert (GPS link + recorded
voice) to their emergency contacts, over the internet if possible and over a
local offline mesh if not.

## Non-negotiable rules

1. **No dummy data.** No sample people, sample contacts, sample coordinates,
   `example.com` addresses, fake heart-rate values, fake telemetry, or simulated
   "test shake" buttons. Every profile, contact, location, sensor value and alert
   must come from real user input or real device sensors. If real data is
   missing, show an honest empty/unknown state - never invent it.
2. **No fake GPS.** An alert may only be created with a real browser GPS fix
   (`source: 'live_gps'`). If there is no fix, show "No real-time location" and
   do not create an alert.
3. **No manual mic buttons.** No "Record Mic" / "Stop Mic". Voice capture is
   fully automatic: it starts by itself on shake or SOS and stops by itself
   after 20 seconds.
4. **No "Start Guard" button.** Protection arms itself on load. On iOS, motion
   sensors need one user gesture, so ask for "tap anywhere once"; after that
   everything is automatic.
5. **Keep it honest to judges.** State clearly in the UI that SEDS cannot prove
   an emergency is real, cannot read intent, has no heart-rate sensor, cannot
   detect falls in another room, and cannot bypass OS/browser permissions.
6. **Filter noise, never block a real SOS.** Prank Guard may delay an alert by a
   short confirmation window, but silence, a second strong signal, or the SOS
   button must always escalate to a real alert.

## Stack

- React 18 + TypeScript + Vite
- Tailwind CSS (utility classes only)
- lucide-react icons
- Express + `ws` (WebSocket) backend, started with `tsx server.ts`, serving the
  Vite build from `dist/` plus the API
- Optional Firebase/Firestore cloud sync
- `nodemailer` for SMTP email providers
- PWA: `public/manifest.webmanifest`, `public/sw.js`, registration in `main.tsx`

## Layout (desktop-first, single screen, three columns in a 3 / 5 / 4 grid)

Header: brand "SEDS", subtitle "Live Safety Console", network mode toggle
(Connected / Offline), silent-mode toggle, "Reset Alerts".

**Left rail - People & Setup**
- Protected People list: select, add, delete.
- Add Protected Person form: name, situation, phone, email, relation, silent
  mode. No contact-name field (contact is the protected person).
- Emergency Contacts list for the selected person.
- Network Mode: "Online Sync - Connected" vs "Offline".
- Silent Mode toggle: "Discreet alerts with no sound or flash".
- Location & Audio card: `Auto Mic: ON`, `Allow / Enable Live Location`,
  `Allow / Enable Microphone`, `Share GPS`, and the note "Voice records
  automatically on SOS/shake".
- Show an `Emergency Contact` badge and whether a contact email is ready.

**Center - Live Protection**
- Status banner: "All Safe & Quiet" / "Automatic Real-Time Guard Starting" /
  "Silent Alert Active" / offline and error states.
- Headline: "Silent Protection Console".
- Sub-line: "Live browser GPS, ambient voice capture, and automatic false-alarm
  filtering synced across devices - even offline."
- One big red **Send Real SOS Now** button.
- "Try a Real-Life Situation" cards for real triggers only: dropped phone /
  impact, slip or fall, feeling unsafe, workplace hazard, health trouble. Each
  card uses live sensor values; none contain canned numbers.
- **Sensors** settings panel: arming state, shake on/off, sensitivity slider,
  action mapping per intensity (ignore / status / share GPS / SOS), live readouts
  for impact G, rotation deg/s, tilt, ambient sound %, and a mic status line.
- 4-step visual pipeline strip: `1. Sensors` -> `2. AI Filter` ->
  `3. Silent Check` -> `4. Mesh Relay`, animating as the alert moves through it.
  Step 2 is the Prank Guard; step 3 is the cancellable confirmation window.

**Right - Alert Message**
- "Message Sent to Contacts" with live GPS link, voice clip and next steps.
- Alert detail: profile, time, urgency, what happened, where they are, what to
  do next, played-back voice clip, `Open Map` link, delivery status, contacts
  notified, hop path (`Your Device` -> `Peer-Node-A` -> `Peer-Node-B` ->
  `Rescue Desk`).
- Copy message and native share actions (only include a map URL when a valid
  location exists).

Theme: dark teal / emerald palette, dark hero panel, teal accents. **No blue,
cyan or sky colors anywhere.** SOS red is the only alarm color.

## Automatic detection logic

**Shake / impact** (`src/utils/shakeDetection.ts`)
- Listen to `devicemotion`; remove gravity, compute linear G, rotation deg/s and
  tilt.
- Hysteresis peak detection (cross high threshold, re-arm only after falling
  below a low threshold) so one bump is not a shake.
- Thresholds scale with a sensitivity setting (default 55):
  `accelThreshold = 0.85 - 0.6 * (sensitivity / 100)`,
  `gyroThreshold = 160 - 120 * (sensitivity / 100)`.
- If the gyroscope reading is unusable, a strong acceleration alone
  (`accelNorm >= 1.45`) can still qualify.
- Map intensity to actions: light -> status, medium -> share GPS, strong -> SOS.
- Enforce a cooldown (default 1800 ms) between triggered actions.
- Persist settings in `localStorage`.
- iOS: request `DeviceMotionEvent.requestPermission()` on the first gesture.

**Voice / scream** (`src/utils/liveCapture.ts`)
- Compute RMS loudness from the mic in an `AudioContext` loop.
- If loudness stays above ~78% for ~350 ms, fire an automatic SOS ("Scream /
  Loud Distress Detected"), then require the level to drop below ~35% before
  re-arming, plus the shared cooldown.
- Only loudness is analysed - no keyword, scream-classifier or intent detection;
  label it that way in the UI.

**Voice evidence**
- On shake or SOS, if no clip exists yet, start `MediaRecorder` automatically and
  stop it after 20 seconds; attach the clip to the alert.

**GPS**
- `watchPosition` with high accuracy; keep the last fix in state with accuracy
  and updated time.
- Guard every render with `hasValidLiveLocation()`, an on-screen fallback, and
  null-safe map links, so incomplete mesh alerts can never crash the UI.

## PRANK GUARD / FALSE ALARM FILTER

A dedicated, visible stage - step 2 "AI Filter" - that sits between the sensors
and the SOS. Its job is to stop single bumps, playful shaking, one loud noise
and pocket dialling from spamming contacts, **without ever blocking a real
emergency**.

**Escalation levels**
- `L1 Noticed` - a weak/isolated signal. Log it, update the Sensors panel, send
  nothing. No contact is ever notified at L1.
- `L2 Silent Check` - a plausible event. Start a short, discreet confirmation
  window (8-10 s) with a countdown ring in the center panel, a quiet vibration
  and a small toast if silent mode is off. Do not notify contacts yet.
- `L3 SOS` - the window expires with no response, or a second independent signal
  arrives, or the user taps "Send help now". Only now does the full pipeline run.

**Multi-signal confirmation** (require at least 2 of these before L2)
1. Shake/impact pattern: hysteresis peaks, at least 2 direction changes, above
   the sensitivity-scaled acceleration threshold.
2. Loud distress: sustained RMS above ~78% for ~350 ms (not a single clap).
3. Post-impact stillness or unusual tilt (`tiltDeg >= 65`) after the impact.
4. A deliberate SOS button press always jumps straight to L3.

**Automatic suppression rules**
- Hysteresis + peak arming, so one bump never counts as a shake.
- A 1800 ms cooldown after any triggered action, plus dedupe so the same event
  cannot create two alerts.
- Short "prank" shakes: require the shake pattern to persist, not just one fast
  flick; repeated flicks within 2 s count as one event.
- One pending Silent Check at a time; new signals during a check are merged into
  it and, if strong, escalate immediately.
- After an "I'm OK" cancel, do not fully disarm: apply a longer "prank cooldown"
  (~60 s) and keep watching. A second real event in that window still escalates.
- Never invent a location, contact or sensor value to justify filtering.

**Cancel must be deliberate (anti-prank / anti-coercion)**
- "I'm OK" requires a deliberate action - hold for ~1 s or tap twice - so a
  prankster or an attacker cannot cancel with one accidental tap.
- Cancelling increments a visible `False alarms skipped: N` counter with the last
  skipped time, and writes it to local storage.
- Provide "Send help now" right next to it, so a genuinely scared user can
  escalate without waiting for the countdown.
- The cancel window is short and the whole flow is silent: if nobody responds,
  the alert goes out anyway. Silence must never be treated as consent to skip.

**Honest limits shown in the UI**
- This is signal filtering, not intent detection. It cannot tell a prank from a
  real fall, cannot identify a speaker, and cannot stop a determined person from
  imitating the trigger.
- A real emergency may be suppressed if the user genuinely taps "I'm OK"; that
  is the user's explicit choice, and it is logged.
- The filter reduces noise, it does not replace contacting the person.

## SOS pipeline

`beginLiveDetectionPipeline()` runs: Sensors -> AI Filter -> Silent Check ->
Mesh Relay -> alert record -> local save -> mesh broadcast -> email attempt.

Alert record shape:
`id, createdAt, profileId, profileName, emergencyContact, contactsNotified,
liveLocation, audioClip?, helpfulNote, scenarioId, scenarioTitle, silentMode,
telemetry, plainRiskReason, deliveryStatus, hopIndex, hopPath, summary?`.

Delivery status: `SAVED_OFFLINE` | `PASSED_ALONG` | `DELIVERED`.

## Backend

- `GET /api/health`
- `POST /api/sos-email` - sends the alert to contact emails with a Google Maps
  link and the voice clip as an attachment. Provider chosen by `EMAIL_PROVIDER`:
  `brevo` | `gmail` | `resend` (default `resend`); SMTP providers use
  `nodemailer`. Parse the attachment MIME correctly (`audio/webm;codecs=opus`
  must keep its codec parameter only in the Data URL, not the content type).
  Return a clear success/error payload the UI can show as
  "Automatic email sent" or "email failed".
- `POST /api/incident-summary` - optional Gemini-generated plain-English summary,
  always falling back to a local template.
- `GET /ws` - WebSocket mesh hub that persists state to `.seds-state.json`
  (profiles, contacts, alerts) and broadcasts `state:init`, `peers:count`,
  `profile:upsert`, `profile:delete`, `contacts:update`, `alert:upsert`,
  `alerts:reset`. Validate inbound records and drop incomplete ones instead of
  storing them.
- Serve `dist/` with an SPA fallback; support HTTPS tunnels.

## Offline mesh behaviour

- The local WebSocket mesh stays connected in **both** Connected and Offline
  modes. `isConnected` only controls internet/cloud/external email delivery.
- Offline mode: alerts are stored locally and relayed peer-to-peer; the UI shows
  "Saved Offline" / "Passed Along", never "Sent to email".
- Reconnect automatically after drops and re-sync state.

## Reliability requirements

- Global `ErrorBoundary` that logs the real error and shows a recoverable screen.
- Every optional field on an alert (`liveLocation`, `contactsNotified`,
  `summary`, `audioClip`, `statusNote`) must be treated as possibly missing.
- Reset / prune corrupted records.
- `tsc --noEmit` and `vite build` must pass.
- Never commit `.env`, state files, keys or `node_modules`.

## Definition of done

Survivor-side: open the app, allow location + microphone once, and then do
nothing. Shake the phone or scream: the app captures GPS, records 20 s of voice,
creates an alert, sends an email with a map link and voice attachment, and shows
the alert in the right panel and across mesh peers. In Offline mode the same
alert still saves and relays locally with no invented data.

Prank Guard: tap the phone once or bump it on a table -> nothing is sent.
Shake once -> a short Silent Check appears; pressing "I'm OK" (hold / double tap)
sends nothing and increments "False alarms skipped". Shake hard or scream and
then stay silent -> the check expires and the full SOS with GPS and voice goes
out. A second strong signal during the check escalates immediately.
