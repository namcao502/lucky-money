# Luck Money — Lì xì online

A **Lunar New Year (Tết)** web app for playing **lì xì** (lucky money envelopes) with friends. Create a room, share the code, and everyone picks one envelope to reveal their amount and a random good-luck wish.

## Features

- **Create or join a room** — Host sets the number of envelopes (8–20); players join with a 6-character code.
- **Virtual red envelopes** — Each envelope shows a random VND amount when opened.
- **Tet wishes** — About 20 longer Vietnamese good-luck phrases (e.g. *Chúc gia đình năm mới an khang thịnh vượng*) shown in a popup with the amount.
- **Fireworks & confetti** — Canvas-based animation and Web Audio firework sounds when opening an envelope.
- **Leaderboard** — See who got what after everyone has opened.
- **Lunar New Year theme** — Red and gold styling, lanterns, and decorative accents.

## Tech stack

- **Angular 21** (standalone components, signals)
- **Firebase Realtime Database** — Rooms, envelopes, and player state
- **SCSS** — Theming and layout

## Prerequisites

- Node.js (v18+)
- npm
- A [Firebase](https://console.firebase.google.com/) project with Realtime Database enabled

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

Ensure Realtime Database rules allow read/write for your use case (e.g. authenticated or test mode).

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

Amounts are chosen at random when a room is created, using a weighted pool (VND):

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

## Project structure

```
src/app/
├── app.ts, app.html, app.config.ts, app.routes.ts
├── constants/
│   └── tet-wishes.ts          # ~20 Vietnamese Tet wishes (longer phrases)
├── components/
│   └── envelope/              # Red envelope (flip, amount, seal)
├── pages/
│   ├── home/                  # Menu, create room, join room
│   └── room/                  # Room code, stats, envelopes, leaderboard
├── services/
│   ├── confetti.service.ts    # Fireworks + confetti + sound
│   ├── firebase.service.ts    # Firebase init
│   └── room.service.ts        # Rooms, envelopes, players (Firebase)
└── environments/
    └── environment.ts         # Firebase config
```

## License

Private / use as you like.
