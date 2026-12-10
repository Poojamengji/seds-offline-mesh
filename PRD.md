# SEDS - Product Requirements Document (PRD)

**Product:** SEDS - Silent Emergency Detection System + Offline Emergency Mesh
**Version:** 1.0 (hackathon final demo)
**Status:** Live demo build
**Repo:** https://github.com/Poojamengji/seds-offline-mesh (`main`)

---

## 1. Problem

People in danger often cannot unlock a phone, open an app, find a contact and
explain what happened. Existing SOS apps assume the victim is calm, has signal
and can press a button. SEDS assumes the opposite: the victim does nothing, and
the phone notices and asks for help.

## 2. Product in one line

SEDS turns an ordinary phone into a silent guardian: it watches motion, sound
and GPS, filters out pranks and false alarms, and automatically sends a live GPS
link plus recorded voice evidence to emergency contacts - online, or through a
local offline mesh when there is no internet.

## 3. Goals

| # | Goal | Measure |
|---|------|---------|
| G1 | Fully automatic detection | Shake/scream triggers SOS with zero taps |
| G2 | Real evidence, no fabrication | Every alert has real GPS and/or voice; no dummy data |
| G3 | Fewer false alarms | Isolated bumps and single loud noises send nothing |
| G4 | Never block a real emergency | Unanswered check auto-sends; SOS button bypasses filters |
| G5 | Works offline | Local mesh keeps saving and relaying alerts with no internet |
| G6 | Judge-legible | 4-step pipeline visible on screen during a demo |

## 4. Non-goals

- Medical diagnosis, heart-rate sensing, fall certainty, or intent detection.
- Detecting a fall in another room when the phone is not with the person.
- Bypassing OS/browser permission prompts.
- Replacing emergency services (112/911) or a professional monitoring service.
- Cloud accounts, billing, or multi-tenant admin.

## 5. Users

1. **Protected person** - carries the phone; may be elderly, a student, a worker
   in a hazardous site, or anyone who feels unsafe.
2. **Emergency contact** - receives the email/SMS-style alert, map link and voice
   clip, and can act.
3. **Demo judge / evaluator** - needs to see detection, filtering and delivery
   in under 60 seconds.

## 6. Core flows

### F1 - Arm (one time)
Open app -> ask for Location and Microphone once (iOS also needs one tap for
motion) -> Guard arms automatically. No "Start Guard" button.

### F2 - Automatic detection
Sensor signal -> Prank Guard scoring -> Silent Check (8 s, cancellable) ->
SOS: GPS fix + 20 s voice -> alert saved -> mesh broadcast -> email attempt ->
right panel shows full alert.

### F3 - Prank / false alarm
Weak or isolated signal -> L1 noticed only. Plausible event -> L2 Silent Check.
User holds "I'm okay" for 1 s -> no alert, counter increments, 60 s watch-only
cooldown. Second strong signal during check -> immediate L3 SOS.

### F4 - Explicit SOS
"Send Real SOS Now" -> immediate L3, bypasses Prank Guard and cooldown.

### F5 - Offline
Network mode = Offline -> local WebSocket mesh stays connected, alert saved and
relayed, UI says "Saved Offline / Passed Along"; no claim of email delivery.

## 7. Functional requirements

### 7.1 Profiles and contacts
- Add/select/delete protected people: name, situation, phone, email, relation,
  silent mode.
- Emergency contacts per person with name, phone, optional email.
- Show an "Emergency Contact" badge and email readiness.
- No sample people or contacts ship with the app.

### 7.2 Sensors
- **Motion:** `devicemotion`, gravity removed, linear G, rotation, tilt.
  Hysteresis peak detection, sensitivity slider (default 55), cooldown 1800 ms,
  intensity -> action mapping (ignore / status / share GPS / SOS).
- **Audio:** RMS loudness, sustained >= ~78% for ~350 ms -> distress signal;
  re-arm below ~35%. Loudness only, no keyword detection.
- **GPS:** `watchPosition` high accuracy; accuracy shown; no fabricated fix.
- **Voice:** auto-record 20 s on trigger; attach to alert; playback in UI.

### 7.3 Prank Guard / False Alarm Filter (step 2 "AI Filter")

**Levels**
- **L1 Noticed:** weak/isolated signal. Logged in the Sensors panel. No contact
  notified, no alert record.
- **L2 Silent Check:** plausible event. 8 s countdown, discreet status message,
  optional quiet vibration. No contact notified yet.
- **L3 SOS:** countdown expires, or a second strong signal arrives, or the user
  presses "Send help now". Full pipeline runs.

**Confirmation signals (2+ preferred for L2)**
1. Shake pattern: hysteresis peaks, 2+ direction changes, above scaled threshold.
2. Sustained loudness >= 78% for ~350 ms.
3. Post-impact stillness or tilt >= 65 degrees.
4. Explicit SOS button -> straight to L3.

**Suppression rules**
- One bump is never a shake (hysteresis + re-arm).
- 1800 ms cooldown after any triggered action; duplicate events deduped.
- Repeated flicks within 2 s count as one event.
- One Silent Check at a time; strong signals escalate immediately.
- After cancel: 60 s prank cooldown, sensors stay armed, SOS button still works.
- Nothing is fabricated to justify or suppress an alert.

**Cancel UX (deliberate, anti-prank, anti-coercion)**
- Hold "I'm okay" for 1 s (progress fill) - a single tap never cancels.
- "Send help now" sits next to it and escalates instantly.
- Cancel increments "Prank Guard blocked: N".
- No response is never treated as consent: the alert auto-sends.

**Honest limits shown in UI**
- Filters signals, not intent; cannot verify a real emergency, a speaker, or
  emotion; a real event can be suppressed only by the user's explicit hold, and
  that is logged.

### 7.4 Alert record
`id, createdAt, profileId, profileName, emergencyContact, contactsNotified,
liveLocation, audioClip?, helpfulNote, scenarioId, scenarioTitle, silentMode,
telemetry, plainRiskReason, deliveryStatus, hopIndex, hopPath, summary?`

Status: `SAVED_OFFLINE` | `PASSED_ALONG` | `DELIVERED`.

### 7.5 Delivery
- **Email:** `POST /api/sos-email` via Brevo (default), Gmail or Resend; includes
  Google Maps link and voice clip attachment; clear success/failure surfaced as
  "Automatic email sent" / "email failed".
- **Mesh:** WebSocket `/ws` hub; persists profiles, contacts and alerts;
  broadcasts `state:init`, `peers:count`, `profile:upsert`, `profile:delete`,
  `contacts:update`, `alert:upsert`, `alerts:reset`.
- **Cloud (optional):** Firestore mirror when signed in and online.

### 7.6 Offline behaviour
- Mesh connects in BOTH Connected and Offline modes.
- Connected/Offline only affects internet/cloud/email.
- Auto-reconnect and resync after drops.

### 7.7 Screen layout
Header + 3-column grid (3 / 5 / 4):
- Left: people, contacts, network mode, silent mode, Location & Audio.
- Center: status, Silent Protection Console, SOS button, real-life triggers,
  Sensors settings, 4-step pipeline (Sensors -> AI Filter -> Silent Check ->
  Mesh Relay), Silent Check panel with countdown, hold-to-cancel and
  "Send help now".
- Right: alert message, GPS map link, voice playback, what happened / what next,
  delivery status, contacts notified, hop path, copy/share.

Theme: dark teal / emerald; no blue/cyan/sky; SOS red only.

## 8. Architecture

```
Phone browser (React + TS + Vite, PWA)
  |  devicemotion / geolocation / MediaRecorder / AudioContext
  |-- local state + localStorage (profiles, contacts, alerts, settings)
  |-- WebSocket /ws  <-->  Express + ws mesh hub  <-->  .seds-state.json
  |-- POST /api/sos-email        -> Brevo / Gmail / Resend (nodemailer)
  |-- POST /api/incident-summary -> Gemini, local template fallback
  '-- optional Firestore mirror
```

## 9. Non-functional requirements

- No alert may crash the UI if a field is missing (all optional fields guarded).
- Global ErrorBoundary logs the real error and offers recovery.
- `tsc --noEmit` and `vite build` must pass before every push.
- Secrets (`.env`, keys) and state files never committed.
- Mobile-first usable in Chrome on Android over HTTPS.

## 10. Success metrics (demo)

- Time from shake/scream to on-screen alert: < 10 s.
- Isolated bump -> zero alerts.
- Hold-cancel -> zero alerts, counter increments.
- Unanswered Silent Check -> alert + email attempt.
- Offline mode -> alert stored and relayed, no false "email sent" claim.

## 11. Risks and mitigations

| Risk | Mitigation |
|------|-----------|
| False positives from TV, music, vehicles | 2+ signals, 8 s check, cooldown |
| Prankster cancels, or attacker forces cancel | Hold-to-cancel, silence = send, logged |
| No GPS indoors | Honest "no location" state, no fabricated map |
| No internet | Offline mesh keeps saving and relaying |
| Judges think it fakes data | No dummy data; live sensor readouts on screen |
| Demo phone browser blocks mic/motion | In-app permission helpers + one-tap arming |

## 12. 60-second demo script

1. Show empty, real profile + real contact email.
2. Tap once: "Guard armed", GPS + mic live.
3. Bump the phone on the table -> nothing sent (Prank Guard blocked).
4. Shake hard / scream -> Silent Check countdown starts.
5. Let it run out -> alert appears with map link + voice; email sent.
6. Press SOS button -> instant alert, no waiting.
7. Switch to Offline -> alert still saved and relayed on the mesh.
8. State limits honestly: no intent detection, no heart rate, no other-room
   detection, permissions cannot be bypassed.

## 13. Out of scope / next

- SMS/WhatsApp gateway, on-device ML scream classifier, watch/BLE fall sensor,
  multi-language, responder dashboard with live map, encrypted peer mesh.
