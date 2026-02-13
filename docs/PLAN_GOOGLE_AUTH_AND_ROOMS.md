# Plan: Google Sign-In, Room List, and Custom Envelope Values

This document outlines the plan to add:
1. **Sign in with Google**
2. **Show all available rooms**
3. **Create room with number of envelopes and their values**

---

## Implementation status

**Implemented.** For current behavior and data model see the main [README](../README.md). Notable additions since this plan:

- **Leaderboard in DB** — Each room has `rooms/{code}/leaderboard` (array of `{ id, name, amount }`), updated on join, open envelope, and reset. Rejoining the same room does not duplicate entries.
- **Delete room** — Host can delete a room only from the **room list** page (not from the room/envelope page).
- **Ambient fireworks** — Fireworks run on all pages (started from app root); burst + sound still on envelope open.

---

## Current State (Summary)

- **Auth:** None. Users are identified by a Firebase push-key and display name stored in `sessionStorage`. No persistent identity.
- **Rooms:** Stored under `rooms/{code}` in Realtime Database. No index of rooms; users join only by entering a 6-character code.
- **Envelopes:** On create/reset, each envelope gets a **random** amount from a fixed weighted pool (e.g. 1k–200k VND). Host only chooses **count** (8/12/16/20), not values.

---

## Milestone 1: Google Sign-In

### Goals
- User can sign in with Google (and optionally sign out).
- Identity is persistent across sessions (Firebase Auth).
- Room creation and joining are tied to the signed-in user where needed.

### Technical Steps
1. **Add Firebase Auth**
   - Add `firebase/auth` and (if needed) `@angular/fire` or use Auth directly in a new `AuthService`.
   - In Firebase Console: enable **Google** sign-in in Authentication → Sign-in method.
   - Keep `environment.firebase` as-is; Auth uses the same config.

2. **Auth service**
   - New `AuthService`: `signInWithGoogle()`, `signOut()`, `user` (signal or observable of `User | null`).
   - Use `signInWithPopup(getAuth(app), new GoogleAuthProvider())` and persist state via `onAuthStateChanged`.
   - Optional: use Angular `provideAuth` from `@angular/fire/auth` or wrap Firebase Auth in a simple injectable.

3. **Guard and routing**
   - **Auth guard:** Allow access to app only when user is signed in; redirect to a dedicated login page (or show login on home) if not.
   - **Login page / block:** A small view with “Đăng nhập bằng Google” that calls `AuthService.signInWithGoogle()`. After sign-in, redirect to home or room list.

4. **Session vs Auth**
   - Replace or supplement `sessionStorage` player identity with Firebase Auth UID and display name/email.
   - `RoomService`: use `auth.currentUser?.uid` (or AuthService’s user) as the canonical player id for host/player; keep or derive display name from Auth (e.g. `user.displayName`).

5. **Database rules (Realtime Database)**
   - Update rules so that:
     - Reading/writing room data is allowed only for authenticated users (or keep read open for join-by-code if you want anonymous join).
   - Define whether unauthenticated users can still join by code (e.g. view-only or limited join). Plan this in the next milestone.

### Deliverables
- User must sign in with Google to use the app (or to create/see room list, depending on product choice).
- `AuthService` + login UI + auth guard.
- README/configuration note: enable Google provider in Firebase Console.

---

## Milestone 2: Show All Available Rooms

### Goals
- A single list of “available” rooms (e.g. not yet full, or not all envelopes opened).
- User can open a room from the list (navigate to `/room/:code` or join in place).

### Data Model (Realtime Database)
- **Option A – Room index:** Maintain a separate node, e.g. `roomIndex/{roomCode}`, with metadata: `hostName`, `createdAt`, `envelopeCount`, `playerCount`, `allOpened`, etc. Update it when a room is created, when envelopes are all opened, or when the room is reset.
- **Option B – Query list:** If you add a “status” or “createdAt” field under each room, you can’t really “list all rooms” with Realtime DB without loading all `rooms/` (not scalable). So a **room index** is recommended.
- **Structure suggestion:**
  - `roomIndex/{roomCode}: { createdBy: uid, createdAt, envelopeCount, playerCount, allOpened, hostDisplayName? }`
  - On `createRoom`: write to `rooms/{code}` as now, and write to `roomIndex/{code}`.
  - On `resetRoom` / when last envelope is opened: update `roomIndex/{code}` (e.g. `allOpened: true`).
  - Optionally: when a room is “finished” or deleted, remove or mark it in `roomIndex` so the list only shows “available” rooms.

### App Flow
- **Home (or new “Room list” page):** After login, show two entry points: “Tạo phòng” and “Danh sách phòng”.
- **Room list:** Read `roomIndex` (or a subset) with `onValue` or equivalent; display as cards or table (room code, host, count, opened/total, “Vào phòng” button). Navigate to `/room/:code` and call existing `joinRoom` (with current user’s name from Auth).

### Security / Rules
- List rooms: only authenticated users can read `roomIndex` (and optionally `rooms` if you need room details for the list).
- Joining: only authenticated users can write to `rooms/{code}/players`.

### Deliverables
- `roomIndex` (or equivalent) maintained on create/reset/all-opened.
- New “Room list” UI reading from `roomIndex`.
- Navigation from list to room (join by code + auth).

---

## Milestone 3: Create Room with Number of Envelopes and Their Values

### Goals
- Host chooses **number of envelopes** (as today) **and** the **value(s)** of those envelopes (e.g. total budget and distribution, or explicit amount per envelope).

### Option A – Fixed amount per envelope
- Host enters: count (e.g. 8) and one amount (e.g. 50,000 VND). All 8 envelopes get 50,000.
- Simple; less “lucky” feel.

### Option B – Total budget + random split
- Host enters: total budget (e.g. 500,000 VND) and count (e.g. 10). App splits the amount randomly among envelopes (e.g. algorithm to partition 500k into 10 positive amounts).
- Keeps randomness; one number to input.

### Option C – Explicit list of amounts
- Host enters: count and then each amount (e.g. 10k, 20k, 50k, 100k, …) or a comma-separated list. Envelopes are filled with these amounts (shuffled).
- Most flexible; slightly more complex UI (e.g. 8 fields or “add amount” then shuffle).

### Recommended for minimal change and flexibility: **Option C (explicit list, shuffled)**
- Create room form: “Số bao” (count) + “Giá trị từng bao (VND)” – e.g. input several amounts (or “add” rows), then shuffle and assign to envelopes. If user enters fewer amounts than count, you can either error or repeat/expand (e.g. fill rest with 0 or with last value – define in plan).
- **Data model:** `RoomData.envelopes` already has `amount` per envelope. No structural change; only the **creation** logic changes from “random from pool” to “use host-provided amounts (shuffled)”.

### Implementation Steps
1. **Constants / validation**
   - Define min/max envelope count and min/max amount per envelope (e.g. 1–100, 1000–1,000,000 VND) in constants or `app-text`.
   - Validate total count and list length (e.g. “Số bao” must match number of amounts, or allow “repeat last” to fill).

2. **Create room form (home)**
   - Add a second step or section: after “Số bao lì xì”, add “Giá trị từng bao (VND)”:
     - Either a text area (comma/newline separated) or dynamic list of number inputs.
   - On submit: parse amounts, validate, shuffle, then call `RoomService.createRoom(envelopeCount, hostName, amounts)`.

3. **RoomService.createRoom**
   - New signature: `createRoom(envelopeCount: number, hostName: string, amounts: number[]): Promise<string>`.
   - If `amounts.length === envelopeCount`, shuffle and use. If not, define rule (e.g. reject, or pad with 0 or repeat).
   - Build `envelopes` array with these amounts instead of `pickWeightedAmount()`.
   - Keep `resetRoom` behavior: either keep same amounts (read from current room) or allow host to set new amounts on “Chơi lại” (optional later).

4. **Reset room**
   - Today `resetRoom` regenerates random amounts. New behavior: either reset with same amounts as initial creation (store `initialAmounts` in room or re-use current envelope amounts) or allow host to re-enter amounts. Simplest: reset with same count and same amounts (store in room or in envelope order).

5. **Backward compatibility**
   - Existing rooms created with “random” amounts have no `initialAmounts`. For reset, if no stored template, fall back to current random pool for that room.

### Data model (optional extension)
- Add to `RoomData`: `initialAmounts?: number[]` (optional). On create, store the shuffled amounts’ “template” so reset can use the same. If not present, reset uses random pool.

### Deliverables
- Create room form: envelope count + list of amounts (with validation and shuffle).
- `RoomService.createRoom(count, name, amounts)` and optional `initialAmounts` for reset.
- `app-text` / constants for new labels and errors.
- README update: document new create flow and optional Firebase rules for room metadata.

---

## Order of Implementation and Testing

1. **Milestone 1 (Google Sign-In)** – No room list or envelope-value changes yet. Test: sign in, create/join room by code as today (identity from Auth).
2. **Milestone 2 (Room list)** – After 1. Test: see list, open room from list, join.
3. **Milestone 3 (Envelope values)** – After 1 (and optionally 2). Test: create room with custom amounts, open envelopes, reset with same amounts.

### Documentation and Config Checklist
- [ ] README: enable Google sign-in in Firebase Console, set authorized domains.
- [ ] README: Realtime Database rules for `rooms` and `roomIndex` (authenticated read/write as decided).
- [ ] Environment: no need to change if already using same Firebase project; ensure Auth domain is allowed.

---

## Open Decisions (for product owner)

1. **Anonymous join:** Can users who haven’t signed in still join a room by code (e.g. for quick play)? If yes, guard only “create” and “room list”; allow join by code without Auth.
2. **Room list scope:** Show only rooms created by current user, or all “open” rooms? Affects `roomIndex` query and security rules.
3. **Envelope value UX:** Prefer comma-separated input, or dynamic “add amount” rows, or “total + count” with auto-split?
4. **Reset room:** Always same amounts as creation, or allow host to change amounts when clicking “Chơi lại”?

Once these are decided, implementation can follow this plan in small commits and with tests as per your workflow.
