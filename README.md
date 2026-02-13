# Luck Money — Lì xì online

A **Lunar New Year (Tết)** web app for playing **lì xì** (lucky money envelopes) with friends. Create a room, share the code, and everyone picks one envelope to reveal their amount and a random good-luck wish.

## Features

- **Google Sign-In** — Users sign in with Google to create rooms, join, and view the room list.
- **Create or join a room** — Host sets the number of envelopes (2–20, step 2) and optionally custom VND amounts per envelope (comma-separated); players join with a 6-character code or from the room list.
- **Room list** — See all available rooms (host, envelope count, opened/total) and join with one click.
- **Virtual red envelopes** — Each envelope shows a random or custom VND amount when opened.
- **Tet wishes** — About 20 longer Vietnamese good-luck phrases shown in a popup with the amount.
- **Fireworks & confetti** — Ambient rockets and explosions on all pages; burst + sound when opening an envelope. Canvas-based animation and Web Audio.
- **Leaderboard** — Stored per room in the DB (`rooms/{code}/leaderboard`); see who got what. Rejoining the same room does not duplicate your entry.
- **Lunar New Year theme** — Red and gold styling, lanterns, and decorative accents.
- **Year of the Horse** — Endless running horse animation on the home page (asset: `public/images/horse-running.svg`; replace with any CC0/PD running horse from [FreeSVG](https://freesvg.org/running-horse-silhouette), [SVG Repo](https://www.svgrepo.com/svg/142005/horse-running-silhouette), or [Public Domain Vectors](https://publicdomainvectors.org/en/free-clipart/Running-horse-vector/21341.html)).
- **Delete room** — Host can delete a room only from the **room list** page (not from the envelope grid / room page).

## Tech stack

- **Angular 21** (standalone components, signals)
- **Firebase Authentication** — Google sign-in
- **Firebase Realtime Database** — Rooms, room index, envelopes, and player state
- **SCSS** — Theming and layout

## Prerequisites

- Node.js (v18+)
- npm
- A [Firebase](https://console.firebase.google.com/) project with **Realtime Database** and **Authentication** enabled

## Getting started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure Firebase

Copy your Firebase config into `src/environments/environment.ts`:

```ts
export const environment = {
  firebase: {
    apiKey: 'YOUR_API_KEY',
    authDomain: 'YOUR_PROJECT.firebaseapp.com',
    databaseURL: 'https://YOUR_PROJECT-default-rtdb.firebaseio.com',
    projectId: 'YOUR_PROJECT',
    storageBucket: 'YOUR_PROJECT.appspot.com',
    messagingSenderId: 'YOUR_SENDER_ID',
    appId: 'YOUR_APP_ID',
  },
};
```

**Enable Google sign-in:** In Firebase Console → Authentication → Sign-in method, enable **Google**.

**Realtime Database rules:** Require authentication for rooms and room index. Example (adjust as needed):

```json
{
  "rules": {
    "rooms": {
      ".read": "auth != null",
      ".write": "auth != null"
    },
    "roomIndex": {
      ".read": "auth != null",
      ".write": "auth != null"
    }
  }
}
```

### 3. Run the app

```bash
npm start
```

Open [http://localhost:4200](http://localhost:4200).

## Scripts

| Command        | Description                    |
|----------------|--------------------------------|
| `npm start`    | Start dev server (port 4200)   |
| `npm run build`| Production build → `dist/`     |
| `npm test`     | Run unit tests (Vitest)        |

## Envelope amounts

When creating a room, the host can either:

- **Leave “Giá trị từng bao” empty** — Amounts are chosen at random from a weighted pool (VND):

| Amount   | Weight | Approx. chance |
|----------|--------|----------------|
| 1,000    | 2      | ~7.7%          |
| 2,000    | 2      | ~7.7%          |
| 5,000    | 2      | ~7.7%          |
| 10,000   | 2      | ~7.7%          |
| 20,000   | 5      | ~19.2%         |
| 50,000   | 5      | ~19.2%         |
| 100,000  | 4      | ~15.4%         |
| 200,000  | 4      | ~15.4%         |

Weights are defined in `src/app/services/room.service.ts` (`AMOUNT_POOL`).

- **Or enter custom amounts** — Comma-separated VND values (e.g. `10000, 20000, 50000`). The number of values must match the number of envelopes; they are shuffled before being assigned. On “Chơi lại”, the same set of amounts is re-shuffled.

## Database (Realtime Database)

- **`rooms/{code}`** — Room data: `hostId`, `roomName`, `envelopes` (array: `id`, `amount`, `isOpened`, `openedBy`, `wish`), `players` (map by uid: `name`, `amount`, `joinedAt`), **`leaderboard`** (array of `{ id, name, amount }`, sorted by amount desc), optional `initialAmounts` for reset.
- **`roomIndex/{code}`** — Index entry: `createdBy`, `roomName`, `envelopeCount`, `playerCount`, `openedCount`, `allOpened`, `hostDisplayName`. Used for the room list and delete verification.

## Project structure

```
src/app/
├── app.ts, app.html, app.config.ts, app.routes.ts
├── constants/
│   ├── app-text.ts            # Centralized UI strings
│   └── tet-wishes.ts          # ~20 Vietnamese Tet wishes
├── components/
│   └── envelope/              # Red envelope (flip, amount, seal)
├── guards/
│   └── auth.guard.ts          # Require Google sign-in
├── pages/
│   ├── home/                  # Menu, create room, join room, room list link
│   ├── login/                 # Google sign-in
│   ├── room/                  # Room code, stats, envelopes, leaderboard
│   └── room-list/             # List all rooms, join from list
├── services/
│   ├── auth.service.ts       # Firebase Auth (Google)
│   ├── confetti.service.ts   # Fireworks + confetti + sound
│   ├── firebase.service.ts   # Firebase init
│   └── room.service.ts       # Rooms, roomIndex, envelopes, players, leaderboard
└── environments/
    └── environment.ts        # Firebase config
```

## License

Private / use as you like.
