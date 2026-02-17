# Lucky Money App - Workflow Documentation

## Overview

Lucky Money (Lì Xì) is a web application for Vietnamese Lunar New Year celebrations where users can create virtual red envelope rooms, invite friends to join, and have everyone pick random monetary amounts with Tet wishes.

## Application Architecture

### Tech Stack
- **Frontend**: Angular 21 (standalone components, signals)
- **Authentication**: Firebase Authentication (Google sign-in)
- **Database**: Firebase Realtime Database
- **State Management**: Angular signals + sessionStorage

### Key Design Patterns
- **Optimistic UI**: Local state updates before Firebase confirmation
- **Real-time Sync**: Firebase listeners for live updates across all users
- **Session Persistence**: Player identity stored in sessionStorage
- **Transaction Safety**: Firebase transactions prevent race conditions

---

## User Flows

### 1. Authentication Flow

```
┌─────────────────────────────────────────────────────────────┐
│ User visits app (any route)                                  │
└─────────────────┬───────────────────────────────────────────┘
                  │
                  ▼
         ┌────────────────┐
         │  Auth Guard    │
         │  Checks Login  │
         └────────┬───────┘
                  │
         ┌────────┴────────┐
         │                 │
    ✓ Signed In      ✗ Not Signed In
         │                 │
         ▼                 ▼
  ┌─────────────┐   ┌──────────────┐
  │ Continue to │   │ Redirect to  │
  │ Destination │   │ /login page  │
  └─────────────┘   └──────┬───────┘
                           │
                           ▼
                  ┌─────────────────┐
                  │ Click "Sign in  │
                  │  with Google"   │
                  └────────┬────────┘
                           │
                           ▼
                  ┌─────────────────┐
                  │ Firebase Google │
                  │ Popup Auth      │
                  └────────┬────────┘
                           │
                    ┌──────┴──────┐
                    │             │
               Success         Failure
                    │             │
                    ▼             ▼
            ┌──────────┐    ┌─────────┐
            │Navigate  │    │  Show   │
            │ to /home │    │  Error  │
            └──────────┘    └─────────┘
```

**Files Involved:**
- `src/app/guards/auth.guard.ts` - Route protection
- `src/app/services/auth.service.ts` - Firebase authentication
- `src/app/pages/login/login.ts` - Login page logic

---

### 2. Create Room Flow

```
┌────────────────────────────────────────────────────────────┐
│ Home Page (/home)                                           │
│ User clicks "Tạo phòng" (Create Room)                       │
└─────────────────┬──────────────────────────────────────────┘
                  │
                  ▼
         ┌────────────────────┐
         │ Fill Create Form:  │
         │ • Room Name        │
         │ • Host Name        │
         │ • Envelope Count   │
         │ • Custom Amounts?  │
         └─────────┬──────────┘
                   │
                   ▼
         ┌──────────────────┐
         │ Client Validation│
         │ • Required fields│
         │ • Amount count   │
         └─────────┬────────┘
                   │
                   ▼
         ┌────────────────────────┐
         │ RoomService.createRoom │
         └─────────┬──────────────┘
                   │
          ┌────────┴────────┐
          │ Error Handling  │
          └────────┬────────┘
                   │
         ┌─────────┴──────────┐
         │                    │
    ✓ Success           ✗ Error
         │                    │
         ▼                    ▼
┌─────────────────┐   ┌──────────────────┐
│ 1. Generate     │   │ Display error:   │
│    6-char code  │   │ • Name exists    │
│ 2. Check unique │   │ • Network error  │
│ 3. Create room  │   │ • Code collision │
│    in Firebase  │   └──────────────────┘
│ 4. Add to index │
│ 5. Set session  │
│ 6. Navigate to  │
│    /room/{code} │
└─────────────────┘
```

**Room Creation Process:**

1. **Validation** (client-side):
   - Room name required
   - Host name required
   - If custom amounts: count must match envelope count

2. **Uniqueness Check**:
   - Query `/roomIndex` for existing room names
   - Case-insensitive comparison

3. **Code Generation**:
   - Generate random 6-character code (A-Z, 2-9, no I/O/0/1)
   - Check if code exists in `/rooms/{code}`
   - Retry up to 10 times on collision
   - Throw error if all attempts fail

4. **Envelope Setup**:
   - If custom amounts: shuffle and use
   - If random: weighted random selection from pool:
     ```
     1,000đ   (weight: 2)
     2,000đ   (weight: 2)
     5,000đ   (weight: 2)
     10,000đ  (weight: 2)
     20,000đ  (weight: 5)
     50,000đ  (weight: 5)
     100,000đ (weight: 4)
     200,000đ (weight: 4)
     ```

5. **Database Structure**:
   ```
   /rooms/{code}
     ├─ hostId: string
     ├─ createdAt: number
     ├─ roomName: string
     ├─ envelopes: EnvelopeData[]
     ├─ players: { [uid]: PlayerData }
     ├─ leaderboard: LeaderboardEntry[]
     └─ initialAmounts?: number[] (for reset)

   /roomIndex/{code}
     ├─ createdBy: string
     ├─ createdAt: number
     ├─ roomName: string
     ├─ envelopeCount: number
     ├─ playerCount: number
     ├─ openedCount: number
     ├─ allOpened: boolean
     └─ hostDisplayName: string
   ```

**Files Involved:**
- `src/app/pages/home/home.ts` - Create form logic
- `src/app/pages/home/home.html` - Create form UI
- `src/app/services/room.service.ts` - Room creation logic

---

### 3. Join Room Flow

```
┌────────────────────────────────────────────────────────────┐
│ Room List Page (/rooms)                                     │
│ User clicks "Vào phòng" on a room card                      │
└─────────────────┬──────────────────────────────────────────┘
                  │
                  ▼
         ┌──────────────────┐
         │ RoomService.     │
         │ joinRoom(code)   │
         └─────────┬────────┘
                   │
         ┌─────────┴──────────┐
         │                    │
    Room Exists          Not Found
         │                    │
         ▼                    ▼
┌─────────────────┐   ┌──────────────┐
│ Check if all    │   │ Show error & │
│ envelopes opened│   │ stay on list │
└────────┬────────┘   └──────────────┘
         │
    ┌────┴────┐
    │         │
All Opened  Active Room
    │         │
    ▼         ▼
┌─────────┐  ┌──────────────────┐
│ Set as  │  │ Check if user    │
│ Viewer  │  │ already in room  │
│ (view-  │  │ (by Google UID)  │
│  only)  │  └────────┬─────────┘
└────┬────┘           │
     │          ┌─────┴─────┐
     │          │           │
     │       Rejoin      New Join
     │          │           │
     │          ▼           ▼
     │  ┌────────────┐  ┌────────────┐
     │  │Update name │  │ Add player │
     │  │Keep amount │  │ to room    │
     │  └────────────┘  │ amount=null│
     │                  └────────────┘
     │                       │
     └───────────────────────┴─────┐
                                   │
                                   ▼
                          ┌─────────────────┐
                          │ Update:         │
                          │ • Leaderboard   │
                          │ • Player count  │
                          │ • Session state │
                          └────────┬────────┘
                                   │
                                   ▼
                          ┌─────────────────┐
                          │ Navigate to     │
                          │ /room/{code}    │
                          └─────────────────┘
```

**Join Scenarios:**

1. **New Player**:
   - Add to `/rooms/{code}/players/{uid}`
   - Add to leaderboard with null amount
   - Increment player count in index

2. **Rejoin** (same Google account):
   - Update name (allows name change)
   - Keep existing amount (if already played)
   - Update leaderboard entry

3. **Viewer Mode** (all envelopes opened):
   - Can view room and leaderboard
   - Cannot pick envelopes
   - Set `isViewOnly = true` in session

**Files Involved:**
- `src/app/pages/room-list/room-list.ts` - Join button logic
- `src/app/services/room.service.ts` - Join logic

---

### 4. Play Game Flow (Open Envelope)

```
┌────────────────────────────────────────────────────────────┐
│ Room Page (/room/{code})                                    │
│ User clicks an envelope                                      │
└─────────────────┬──────────────────────────────────────────┘
                  │
         ┌────────┴────────┐
         │ Check if user   │
         │ already opened  │
         └────────┬────────┘
                  │
         ┌────────┴────────┐
         │                 │
    Already Opened    Not Opened
         │                 │
         ▼                 ▼
    ┌─────────┐   ┌──────────────────┐
    │ Return  │   │ Generate random  │
    │ (no-op) │   │ Tet wish         │
    └─────────┘   └────────┬─────────┘
                           │
                           ▼
                  ┌─────────────────────┐
                  │ Firebase Transaction│
                  │ on envelope         │
                  └─────────┬───────────┘
                            │
                    ┌───────┴────────┐
                    │                │
              Already Opened    Available
                    │                │
                    ▼                ▼
              ┌──────────┐    ┌──────────────┐
              │ Abort    │    │ Mark opened  │
              │ Return   │    │ Save wish    │
              │ null     │    │ Get amount   │
              └──────────┘    └──────┬───────┘
                                     │
                                     ▼
                            ┌─────────────────┐
                            │ Update Room:    │
                            │ 1. Player amount│
                            │ 2. Leaderboard  │
                            │ 3. Index stats  │
                            │ 4. Check if all │
                            │    opened       │
                            └────────┬────────┘
                                     │
                                     ▼
                            ┌─────────────────┐
                            │ Optimistic UI:  │
                            │ Update local    │
                            │ state before    │
                            │ Firebase confirm│
                            └────────┬────────┘
                                     │
                                     ▼
                            ┌─────────────────┐
                            │ Show Result:    │
                            │ • Amount popup  │
                            │ • Tet wish      │
                            │ • Confetti      │
                            └─────────────────┘
```

**Envelope Opening Process:**

1. **Client Check**: Verify user hasn't opened before
2. **Transaction**: Atomic update to prevent double-opening
3. **Update Cascade**:
   - Player's amount in `/rooms/{code}/players/{uid}`
   - Leaderboard sorted by amount
   - Room index opened count
   - `allOpened` flag if last envelope

4. **Optimistic UI**:
   - Update local `roomData` signal immediately
   - Firebase subscription will confirm/correct

5. **User Feedback**:
   - Result popup with amount and wish
   - Confetti/fireworks animation
   - Updated leaderboard position

**Envelope Data Structure:**
```typescript
{
  id: number,
  amount: number,
  isOpened: boolean,
  openedBy: string | null,
  wish: string | null
}
```

**Files Involved:**
- `src/app/pages/room/room.ts` - Envelope click handler
- `src/app/components/envelope/envelope.ts` - Envelope component
- `src/app/services/room.service.ts` - Open transaction
- `src/app/services/confetti.service.ts` - Celebration effects

---

### 5. Reset Room Flow (Host Only)

```
┌────────────────────────────────────────────────────────────┐
│ Room Page - All Envelopes Opened                            │
│ Host sees "Chơi lại" (Play Again) button                    │
└─────────────────┬──────────────────────────────────────────┘
                  │
                  ▼
         ┌──────────────────┐
         │ Check if custom  │
         │ amounts were used│
         └────────┬─────────┘
                  │
         ┌────────┴────────┐
         │                 │
   Custom Amounts    Random Amounts
         │                 │
         ▼                 ▼
┌──────────────┐   ┌─────────────────┐
│ Re-shuffle   │   │ Generate new    │
│ initial      │   │ random amounts  │
│ amounts      │   │ from pool       │
└──────┬───────┘   └────────┬────────┘
       │                    │
       └────────┬───────────┘
                │
                ▼
       ┌─────────────────┐
       │ Reset Database: │
       │ 1. Envelopes    │
       │ 2. Players      │
       │ 3. Leaderboard  │
       │ 4. Index stats  │
       └────────┬────────┘
                │
                ▼
       ┌─────────────────┐
       │ Reset Local:    │
       │ • myAmount      │
       │ • resultWish    │
       │ • popup state   │
       └─────────────────┘
```

**Reset Operations:**
- All envelopes → `isOpened: false`, `openedBy: null`
- All players → `amount: null`
- Leaderboard → all amounts set to null
- Index → `openedCount: 0`, `allOpened: false`

**Files Involved:**
- `src/app/pages/room/room.ts` - Reset button handler
- `src/app/services/room.service.ts` - Reset logic

---

### 6. Delete Room Flow (Host Only)

```
┌────────────────────────────────────────────────────────────┐
│ Room List Page (/rooms)                                     │
│ Host clicks "Xóa" (Delete) on their room                    │
└─────────────────┬──────────────────────────────────────────┘
                  │
                  ▼
         ┌──────────────────┐
         │ Show confirmation│
         │ modal            │
         └────────┬─────────┘
                  │
         ┌────────┴────────┐
         │                 │
       Cancel          Confirm
         │                 │
         ▼                 ▼
    ┌────────┐   ┌─────────────────┐
    │ Close  │   │ Verify host:    │
    │ modal  │   │ Check uid ==    │
    └────────┘   │ createdBy       │
                 └────────┬────────┘
                          │
                 ┌────────┴────────┐
                 │                 │
            Not Host           Is Host
                 │                 │
                 ▼                 ▼
           ┌──────────┐   ┌─────────────────┐
           │ Show     │   │ Delete from DB: │
           │ error    │   │ • /rooms/{code} │
           └──────────┘   │ • /roomIndex/   │
                          │   {code}        │
                          └────────┬────────┘
                                   │
                                   ▼
                          ┌─────────────────┐
                          │ If subscribed:  │
                          │ Unsubscribe     │
                          │ from room       │
                          └─────────────────┘
```

**Security:**
- Only the original creator can delete
- Verified by comparing `uid` with `createdBy`
- Firebase security rules should also enforce this

**Files Involved:**
- `src/app/pages/room-list/room-list.ts` - Delete confirmation
- `src/app/services/room.service.ts` - Delete operation

---

## Real-time Synchronization

### Firebase Listeners

```
Component Lifecycle:
  ngOnInit() → Subscribe to Firebase
  ngOnDestroy() → Unsubscribe

Room Page:
  subscribeToRoom(code) {
    onValue('/rooms/{code}', (snapshot) => {
      // Update local roomData signal
      // Triggers Angular change detection
      // Re-renders UI automatically
    })
  }

Room List Page:
  subscribeToRoomIndex() {
    onValue('/roomIndex', (snapshot) => {
      // Update rooms list signal
      // Shows live player counts, progress
    })
  }
```

**What Updates Live:**
- New players joining
- Envelopes being opened
- Leaderboard changes
- Player count, opened count
- Room deletion (room disappears)

**Session Rehydration:**
When a user returns to a room page (e.g., via browser back/refresh):
1. Firebase listener fires with current room data
2. Check if user's Google UID exists in `players`
3. If yes, restore session from database:
   - Set `playerName` from DB
   - Set `playerId` from UID
   - Show their amount on leaderboard

---

## Error Handling

### Error Types (RoomErrorType enum)

```typescript
NETWORK            // Connection/offline issues
PERMISSION         // Firebase rules denial
NOT_FOUND          // Room doesn't exist
ROOM_NAME_EXISTS   // Duplicate room name
NOT_HOST           // Not authorized (delete/reset)
ROOM_CODE_GENERATION_FAILED // All attempts failed
UNKNOWN            // Catch-all
```

### Error Flow

```
Service Layer (room.service.ts):
  try {
    // Firebase operation
  } catch (error) {
    // Classify error type
    // Wrap in RoomError with type
    throw new RoomError(type, message, originalError)
  }

Component Layer:
  try {
    await this.roomService.method()
  } catch (e) {
    if (e instanceof RoomError) {
      switch (e.type) {
        case RoomErrorType.NETWORK:
          this.error.set('Lỗi kết nối...')
        // ... handle each type
      }
    }
  }

Template:
  @if (error()) {
    <p class="error">{{ error() }}</p>
  }
```

**Where Errors Are Caught:**
- `home.ts` - Room creation errors
- `room.ts` - Envelope opening, reset errors
- `room-list.ts` - Join, delete errors

**Error Recovery:**
- User sees Vietnamese error message
- Can retry the operation
- Error clears on next attempt

---

## State Management

### Signal Architecture

```typescript
// Service (RoomService)
readonly roomData = signal<RoomData | null>(null)
readonly playerName = signal<string>('')
readonly playerId = signal<string>('')
readonly isHost = signal(false)
readonly isViewOnly = signal(false)

// Component (RoomPage)
protected myAmount = signal<number | null>(null)
protected error = signal('')
protected resultWish = signal('')

// Computed signals
protected hasOpened = computed(() =>
  this.roomService.hasCurrentPlayerOpened()
)
protected players = computed(() =>
  this.room()?.leaderboard ?? []
)
```

### Session Storage

```typescript
// Stored on join/create
sessionStorage.setItem('playerName', name)
sessionStorage.setItem('playerId', uid)
sessionStorage.setItem('isViewOnly', 'true/false')

// Cleared on browser close
// Survives page refresh within session
```

### Local Storage

Currently not used in the application.

---

## Performance Optimizations

### 1. Optimistic UI Updates
- Update local state immediately
- Don't wait for Firebase confirmation
- Firebase listener will correct if needed

```typescript
// Before Firebase completes
this.roomData.set({
  ...room,
  envelopes: updatedEnvelopes,
  leaderboard: sortedLeaderboard
})

// Then await Firebase
await set(ref(...), data)
```

### 2. Computed Signals
- Memoized derived state
- Only recompute when dependencies change

```typescript
protected players = computed(() => {
  const room = this.room() // dependency
  return room?.leaderboard ?? []
})
```

### 3. Index for Efficient Queries
- `/roomIndex` has denormalized data
- Avoid reading all rooms to show list
- Only read full room when joining

### 4. Transaction for Race Conditions
- Atomic envelope opening
- Prevents two users opening same envelope

```typescript
runTransaction(envelopeRef, (current) => {
  if (current.isOpened) return undefined // abort
  return { ...current, isOpened: true }
})
```

---

## Security Considerations

### Firebase Security Rules (should exist)

```javascript
{
  "rules": {
    "rooms": {
      "$roomCode": {
        ".read": "auth != null",
        ".write": "auth != null && (
          !data.exists() ||
          data.child('hostId').val() === auth.uid
        )"
      }
    },
    "roomIndex": {
      "$roomCode": {
        ".read": "auth != null",
        ".write": "auth != null && (
          !data.exists() ||
          root.child('rooms').child($roomCode)
            .child('hostId').val() === auth.uid
        )"
      }
    }
  }
}
```

### Client-side Guards
- `authGuard` on all protected routes
- Host verification before delete/reset
- Transaction prevents envelope double-opening

---

## Data Models

### EnvelopeData
```typescript
{
  id: number              // 0-based index
  amount: number          // VND amount
  isOpened: boolean       // Open state
  openedBy: string | null // Player name
  wish: string | null     // Tet wish text
}
```

### PlayerData
```typescript
{
  name: string           // Display name
  amount: number | null  // Envelope amount (null = not opened)
  joinedAt: number       // Timestamp
}
```

### LeaderboardEntry
```typescript
{
  id: string            // Google UID
  name: string          // Display name
  amount: number | null // Sorted desc (nulls last)
}
```

### RoomData
```typescript
{
  hostId: string                     // Creator's Google UID
  createdAt: number                  // Timestamp
  roomName: string                   // User-defined name
  envelopes: EnvelopeData[]         // Envelope array
  players: Record<uid, PlayerData>   // Player map
  leaderboard: LeaderboardEntry[]   // Sorted array
  initialAmounts?: number[]          // For reset
}
```

### RoomIndexEntry
```typescript
{
  createdBy: string        // Creator's Google UID
  createdAt: number        // Timestamp
  roomName: string         // For display
  envelopeCount: number    // Total envelopes
  playerCount: number      // Current players
  openedCount: number      // Opened envelopes
  allOpened: boolean       // Game finished?
  hostDisplayName: string  // Host's name
}
```

---

## File Structure Reference

```
src/app/
├── guards/
│   └── auth.guard.ts          # Route protection
├── services/
│   ├── auth.service.ts        # Google authentication
│   ├── firebase.service.ts    # Firebase initialization
│   ├── room.service.ts        # Room CRUD + real-time
│   └── confetti.service.ts    # Celebration effects
├── pages/
│   ├── login/
│   │   ├── login.ts           # Login logic
│   │   └── login.html         # Login UI
│   ├── home/
│   │   ├── home.ts            # Create room logic
│   │   └── home.html          # Create form UI
│   ├── room-list/
│   │   ├── room-list.ts       # Join/delete logic
│   │   └── room-list.html     # Room cards UI
│   └── room/
│       ├── room.ts            # Game logic
│       └── room.html          # Envelope grid UI
├── components/
│   └── envelope/
│       ├── envelope.ts        # Envelope component
│       └── envelope.html      # Envelope flip UI
└── constants/
    ├── app-text.ts            # UI text constants
    └── tet-wishes.ts          # Random wish list
```

---

## Common Scenarios

### Scenario 1: Host Creates Room for Party

1. Host signs in with Google
2. Clicks "Tạo phòng" on home page
3. Enters "Tết 2025" as room name, 10 envelopes
4. Room code "ABC123" generated
5. Host shares code with friends via chat
6. Friends go to room list, find "Tết 2025", click join
7. Everyone picks envelopes
8. Leaderboard updates in real-time
9. Host clicks "Chơi lại" to reset for another round

### Scenario 2: Player Rejoins After Disconnect

1. Player was in room "XYZ789", picked 50,000đ
2. Browser crashes or tab closes
3. Player signs back in with same Google account
4. Goes to room list, joins "XYZ789" again
5. Session rehydrates: name from DB, amount shows 50,000đ
6. Leaderboard shows their previous position
7. Cannot pick another envelope (already opened)

### Scenario 3: Late Arrival (All Opened)

1. All 16 envelopes already opened in room "DEF456"
2. New player joins from room list
3. Automatically set as viewer (`isViewOnly: true`)
4. Can see leaderboard and results
5. Cannot pick envelopes (all gone)
6. If host resets, becomes active player

---

## Troubleshooting Guide

### Issue: Room not appearing in list
- Check Firebase auth (signed in?)
- Check Firebase rules (read permission?)
- Check network (offline?)
- Check console for subscription errors

### Issue: Envelope won't open
- Already opened? (check `hasOpened()`)
- Transaction conflict? (rare, retry)
- Network error? (error message shown)

### Issue: Leaderboard not updating
- Check Firebase listener active
- Check console for errors
- Refresh page to re-subscribe

### Issue: Can't delete room
- Are you the host? (`createdBy === uid`)
- Check network connection
- Check Firebase rules

### Issue: Lost progress after browser close
- Expected: sessionStorage clears
- Solution: Rejoin with same Google account
- Data rehydrates from Firebase

---

## Future Enhancements

### Possible Features
- [ ] Copy room code button on room page
- [ ] Share room link (deep linking)
- [ ] Custom Tet wishes by host
- [ ] Sound effects toggle
- [ ] Dark mode
- [ ] Room passwords
- [ ] Envelope reveal animation sync
- [ ] Chat in room
- [ ] Multiple rounds tracking
- [ ] Export leaderboard screenshot

### Technical Improvements
- [ ] Add Firebase security rules
- [ ] Add unit tests
- [ ] Add e2e tests
- [ ] Performance monitoring
- [ ] Error logging service
- [ ] Offline support (PWA)
- [ ] Rate limiting on room creation

---

## Conclusion

The Lucky Money app follows a simple but robust architecture:
- **Real-time**: Firebase listeners keep everyone in sync
- **Safe**: Transactions prevent race conditions
- **Resilient**: Comprehensive error handling with user feedback
- **Fast**: Optimistic UI updates, computed signals
- **Clean**: Standalone components, signals-based state

The workflow prioritizes user experience with instant feedback, automatic synchronization, and graceful error recovery.
