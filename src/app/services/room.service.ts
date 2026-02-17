import { Injectable, inject, signal, OnDestroy } from '@angular/core';
import {
  ref,
  set,
  get,
  remove,
  onValue,
  runTransaction,
  Unsubscribe,
  Database,
} from 'firebase/database';
import { AuthService } from './auth.service';
import { FirebaseService } from './firebase.service';

export enum RoomErrorType {
  NETWORK = 'NETWORK',
  PERMISSION = 'PERMISSION',
  NOT_FOUND = 'NOT_FOUND',
  ROOM_NAME_EXISTS = 'ROOM_NAME_EXISTS',
  NOT_HOST = 'NOT_HOST',
  ROOM_CODE_GENERATION_FAILED = 'ROOM_CODE_GENERATION_FAILED',
  UNKNOWN = 'UNKNOWN',
}

export class RoomError extends Error {
  constructor(
    public type: RoomErrorType,
    message: string,
    public originalError?: unknown
  ) {
    super(message);
    this.name = 'RoomError';
  }
}

export interface EnvelopeData {
  id: number;
  amount: number;
  isOpened: boolean;
  openedBy: string | null;
  /** Tet wish shown when this envelope was opened (stored so it appears on the back). */
  wish?: string | null;
}

export interface PlayerData {
  name: string;
  amount: number | null;
  joinedAt: number;
}

/** Stored in DB per room for easy tracking; sorted by amount desc (nulls last). */
export interface LeaderboardEntry {
  id: string;
  name: string;
  amount: number | null;
}

export interface RoomData {
  hostId: string;
  createdAt: number;
  /** User-defined room name (entered when creating). */
  roomName: string;
  envelopes: EnvelopeData[];
  players: Record<string, PlayerData>;
  /** Leaderboard stored in DB for each room; sorted by amount desc. */
  leaderboard: LeaderboardEntry[];
  /** Optional: amounts used when room was created (for reset). */
  initialAmounts?: number[] | null;
}

/** Metadata for room list (roomIndex in DB). */
export interface RoomIndexEntry {
  createdBy: string;
  createdAt: number;
  /** User-defined name; may be missing for rooms created before this field existed. */
  roomName?: string;
  envelopeCount: number;
  playerCount: number;
  openedCount: number;
  allOpened: boolean;
  hostDisplayName: string;
}

const AMOUNT_POOL: { amount: number; weight: number }[] = [
  { amount: 1000, weight: 2 },
  { amount: 2000, weight: 2 },
  { amount: 5000, weight: 2 },
  { amount: 10000, weight: 2 },
  { amount: 20000, weight: 5 },
  { amount: 50000, weight: 5 },
  { amount: 100000, weight: 4 },
  { amount: 200000, weight: 4 },
];

function pickWeightedAmount(): number {
  const totalWeight = AMOUNT_POOL.reduce((sum, item) => sum + item.weight, 0);
  let random = Math.random() * totalWeight;
  for (const item of AMOUNT_POOL) {
    random -= item.weight;
    if (random <= 0) return item.amount;
  }
  return AMOUNT_POOL[0].amount;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

async function findAvailableRoomCode(db: Database): Promise<string> {
  const MAX_ATTEMPTS = 10;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const code = generateRoomCode();
    const roomRef = ref(db, `rooms/${code}`);
    const existing = await get(roomRef);

    if (!existing.exists()) {
      return code;
    }

    console.warn(`Room code collision: ${code} (attempt ${attempt}/${MAX_ATTEMPTS})`);
  }

  throw new Error('ROOM_CODE_GENERATION_FAILED');
}

function shuffleArray<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function sortLeaderboard(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...entries].sort((a, b) => (b.amount ?? -1) - (a.amount ?? -1));
}

@Injectable({ providedIn: 'root' })
export class RoomService implements OnDestroy {
  private firebase = inject(FirebaseService);
  private auth = inject(AuthService);
  private unsubscribe: Unsubscribe | null = null;

  readonly roomData = signal<RoomData | null>(null);
  readonly playerName = signal<string>(sessionStorage.getItem('playerName') ?? '');
  readonly playerId = signal<string>(sessionStorage.getItem('playerId') ?? '');
  readonly isHost = signal(false);
  /** True when user joined as viewer (all envelopes already opened). */
  readonly isViewOnly = signal(sessionStorage.getItem('isViewOnly') === 'true');

  ngOnDestroy(): void {
    this.unsubscribeRoom();
  }

  /**
   * Create a room. roomName is user-defined and must be unique. If amounts length equals envelopeCount, those values are shuffled and used;
   * otherwise amounts are chosen randomly from the default pool.
   * @throws Error with message 'ROOM_NAME_EXISTS' if a room with the same name (case-insensitive) already exists.
   */
  async createRoom(
    envelopeCount: number,
    hostName: string,
    roomName: string,
    amounts?: number[]
  ): Promise<string> {
    try {
      const trimmedName = roomName.trim();
      const indexRef = ref(this.firebase.db, 'roomIndex');
      const indexSnap = await get(indexRef);
      const index = (indexSnap.val() as Record<string, RoomIndexEntry>) ?? {};
      const nameExists = Object.values(index).some(
        (e) => (e.roomName ?? '').trim().toLowerCase() === trimmedName.toLowerCase()
      );
      if (nameExists) {
        throw new RoomError(RoomErrorType.ROOM_NAME_EXISTS, 'ROOM_NAME_EXISTS');
      }

      const code = await findAvailableRoomCode(this.firebase.db);
      const useCustom =
        Array.isArray(amounts) && amounts.length === envelopeCount && amounts.every((a) => a >= 0);
      const shuffledAmounts = useCustom ? shuffleArray(amounts!) : null;
      const envelopes: EnvelopeData[] = Array.from({ length: envelopeCount }, (_, i) => ({
        id: i,
        amount: shuffledAmounts ? shuffledAmounts[i]! : pickWeightedAmount(),
        isOpened: false,
        openedBy: null,
      }));

      const roomRef = ref(this.firebase.db, `rooms/${code}`);
      const playerId = this.auth.uid!;
      const payload: Record<string, unknown> = {
        hostId: playerId,
        createdAt: Date.now(),
        roomName: roomName.trim(),
        envelopes,
        players: {
          [playerId]: { name: hostName, amount: null, joinedAt: Date.now() },
        },
        leaderboard: [{ id: playerId, name: hostName, amount: null }],
      };
      if (shuffledAmounts) payload['initialAmounts'] = shuffledAmounts;

      await set(roomRef, payload);

      await this.writeRoomIndex(code, {
        createdBy: playerId,
        createdAt: Date.now(),
        roomName: roomName.trim(),
        envelopeCount,
        playerCount: 1,
        openedCount: 0,
        allOpened: false,
        hostDisplayName: hostName,
      });

      this.setSession(hostName, playerId);
      this.isHost.set(true);

      return code;
    } catch (error) {
      if (error instanceof RoomError) throw error;

      if (error instanceof Error) {
        if (error.message === 'ROOM_CODE_GENERATION_FAILED') {
          throw new RoomError(RoomErrorType.ROOM_CODE_GENERATION_FAILED, 'Failed to generate unique room code', error);
        }
        if (error.message.includes('permission')) {
          throw new RoomError(RoomErrorType.PERMISSION, 'Permission denied', error);
        }
        if (error.message.includes('network') || error.message.includes('offline')) {
          throw new RoomError(RoomErrorType.NETWORK, 'Network error', error);
        }
      }

      throw new RoomError(RoomErrorType.UNKNOWN, 'Failed to create room', error);
    }
  }

  async joinRoom(roomCode: string, name: string): Promise<boolean> {
    try {
      const roomRef = ref(this.firebase.db, `rooms/${roomCode}`);
      const snapshot = await get(roomRef);
      if (!snapshot.exists()) {
        throw new RoomError(RoomErrorType.NOT_FOUND, 'Room not found');
      }

      const data = snapshot.val();
      const envelopes: EnvelopeData[] = data.envelopes ?? [];
      const allOpened = envelopes.length > 0 && envelopes.every((e: EnvelopeData) => e.isOpened);

      if (allOpened) {
        this.setSessionViewer(name);
        this.isHost.set(false);
        return true;
      }

      const playerId = this.auth.uid!;
      const existingPlayers = data.players ?? {};
      const isRejoin = existingPlayers[playerId] != null;

      const playerRef = ref(this.firebase.db, `rooms/${roomCode}/players/${playerId}`);
      if (isRejoin) {
        const current = existingPlayers[playerId] as PlayerData;
        await set(playerRef, {
          name,
          amount: current.amount != null ? Number(current.amount) : null,
          joinedAt: current.joinedAt ?? Date.now(),
        });
      } else {
        await set(playerRef, { name, amount: null, joinedAt: Date.now() });
        const playerCount = Object.keys(existingPlayers).length + 1;
        await set(ref(this.firebase.db, `roomIndex/${roomCode}/playerCount`), playerCount);
      }

      const existingLeaderboard = this.normalizeLeaderboard(data.leaderboard, data.players);
      const alreadyInLeaderboard = existingLeaderboard.find((e) => e.id === playerId);
      const newLeaderboard = alreadyInLeaderboard
        ? existingLeaderboard.map((e) =>
            e.id === playerId ? { ...e, name, amount: e.amount } : e
          )
        : [...existingLeaderboard, { id: playerId, name, amount: null }];
      await set(ref(this.firebase.db, `rooms/${roomCode}/leaderboard`), newLeaderboard);

      this.setSession(name, playerId);
      this.isHost.set(data.hostId === playerId);

      return true;
    } catch (error) {
      if (error instanceof RoomError) throw error;

      if (error instanceof Error) {
        if (error.message.includes('permission')) {
          throw new RoomError(RoomErrorType.PERMISSION, 'Permission denied', error);
        }
        if (error.message.includes('network') || error.message.includes('offline')) {
          throw new RoomError(RoomErrorType.NETWORK, 'Network error', error);
        }
      }

      throw new RoomError(RoomErrorType.UNKNOWN, 'Failed to join room', error);
    }
  }

  subscribeToRoom(roomCode: string): void {
    this.unsubscribeRoom();

    const roomRef = ref(this.firebase.db, `rooms/${roomCode}`);
    this.unsubscribe = onValue(
      roomRef,
      (snapshot) => {
        if (!snapshot.exists()) {
          this.roomData.set(null);
          return;
        }
        const data = snapshot.val();
        const envelopes: EnvelopeData[] = (data.envelopes ?? []).map(
          (e: EnvelopeData, i: number) => ({
            id: i,
            amount: e.amount,
            isOpened: e.isOpened ?? false,
            openedBy: e.openedBy ?? null,
            wish: e.wish ?? null,
          })
        );
        // Normalize players so amount is always number | null (persisted when opened, shown on leaderboard when accessing later)
        const rawPlayers = data.players ?? {};
        const players: Record<string, PlayerData> = {};
        for (const [id, p] of Object.entries(rawPlayers)) {
          const entry = p as PlayerData;
          players[id] = {
            name: entry.name,
            amount: entry.amount != null ? Number(entry.amount) : null,
            joinedAt: entry.joinedAt,
          };
        }
        const leaderboard = this.normalizeLeaderboard(data.leaderboard, data.players);
        // Rehydrate session when returning user (same Google) is already in the room
        const uid = this.auth.uid;
        if (uid && players[uid]) {
          this.setSession(players[uid].name, uid);
        } else if (uid && !this.playerId()) {
          this.setSessionViewer(this.auth.displayName);
        }
        this.roomData.set({
          hostId: data.hostId,
          createdAt: data.createdAt,
          roomName: data.roomName ?? '',
          envelopes,
          players,
          leaderboard,
          initialAmounts: data.initialAmounts ?? null,
        });
        this.isHost.set(data.hostId === this.playerId());
      },
      (error) => {
        console.error('Room subscription error:', error);
        this.roomData.set(null);
      }
    );
  }

  async openEnvelope(roomCode: string, envelopeIndex: number, wish?: string): Promise<number | null> {
    try {
      const name = this.playerName();
      let id = this.playerId();
      if (!id && this.auth.uid) {
        id = this.auth.uid;
        this.setSession(name, id);
      }
      const envelopeRef = ref(this.firebase.db, `rooms/${roomCode}/envelopes/${envelopeIndex}`);

      const result = await runTransaction(envelopeRef, (current) => {
        if (!current || current.isOpened) return undefined;
        return { ...current, isOpened: true, openedBy: name, wish: wish ?? null };
      });

      if (!result.committed) return null;

      const amount = result.snapshot.val().amount as number;
      const roomSnap = await get(ref(this.firebase.db, `rooms/${roomCode}/envelopes`));
      const envelopesList = roomSnap.val() as EnvelopeData[] | null;
      const openedCount = Array.isArray(envelopesList)
        ? envelopesList.filter((e: EnvelopeData) => e.isOpened).length
        : 0;
      const allOpened = Array.isArray(envelopesList) && envelopesList.every((e: EnvelopeData) => e.isOpened);
      await set(ref(this.firebase.db, `roomIndex/${roomCode}/openedCount`), openedCount);
      if (allOpened) {
        await this.updateRoomIndexAllOpened(roomCode, true);
      }

      if (id) {
        const playerRef = ref(this.firebase.db, `rooms/${roomCode}/players/${id}`);
        await runTransaction(playerRef, (current) => {
          if (!current) return current;
          return { ...current, amount };
        });
        const roomSnapForLeaderboard = await get(ref(this.firebase.db, `rooms/${roomCode}`));
        const roomDataForLeaderboard = roomSnapForLeaderboard.val() ?? {};
        const currentLeaderboard = this.normalizeLeaderboard(
          roomDataForLeaderboard.leaderboard,
          roomDataForLeaderboard.players ?? {}
        );
        const updated = sortLeaderboard(
          currentLeaderboard.map((e) => (e.id === id ? { ...e, amount } : e))
        );
        await set(ref(this.firebase.db, `rooms/${roomCode}/leaderboard`), updated);
      }

      this.applyOpenToLocalRoomData(roomCode, envelopeIndex, name, wish ?? null, amount, id);
      return amount;
    } catch (error) {
      if (error instanceof RoomError) throw error;

      if (error instanceof Error) {
        if (error.message.includes('permission')) {
          throw new RoomError(RoomErrorType.PERMISSION, 'Permission denied', error);
        }
        if (error.message.includes('network') || error.message.includes('offline')) {
          throw new RoomError(RoomErrorType.NETWORK, 'Network error', error);
        }
      }

      throw new RoomError(RoomErrorType.UNKNOWN, 'Failed to open envelope', error);
    }
  }

  /** Update local roomData so leaderboard and envelopes reflect the open immediately (optimistic UI). */
  private applyOpenToLocalRoomData(
    roomCode: string,
    envelopeIndex: number,
    openedBy: string,
    wish: string | null,
    amount: number,
    playerId: string
  ): void {
    const room = this.roomData();
    if (!room) return;
    const envelopes = room.envelopes.map((e, i) =>
      i === envelopeIndex
        ? { ...e, isOpened: true, openedBy, wish }
        : e
    );
    const players = { ...room.players };
    if (playerId && players[playerId]) {
      players[playerId] = { ...players[playerId], amount };
    }
    const leaderboard = sortLeaderboard(
      room.leaderboard.map((e) => (e.id === playerId ? { ...e, amount } : e))
    );
    this.roomData.set({
      ...room,
      envelopes,
      players,
      leaderboard,
    });
  }

  hasCurrentPlayerOpened(): boolean {
    if (this.isViewOnly()) return true;
    const currentRoom = this.roomData();
    const name = this.playerName();
    if (!currentRoom) return false;
    return currentRoom.envelopes.some((e) => e.openedBy === name);
  }

  async resetRoom(roomCode: string, envelopeCount: number): Promise<void> {
    try {
      const room = this.roomData();
      const initialAmounts = room?.initialAmounts;
      const useInitial =
        Array.isArray(initialAmounts) &&
        initialAmounts.length === envelopeCount &&
        initialAmounts.every((a) => a >= 0);
      const amounts = useInitial ? shuffleArray(initialAmounts) : null;
      const envelopes: EnvelopeData[] = Array.from({ length: envelopeCount }, (_, i) => ({
        id: i,
        amount: amounts ? amounts[i]! : pickWeightedAmount(),
        isOpened: false,
        openedBy: null,
      }));

      const envelopesRef = ref(this.firebase.db, `rooms/${roomCode}/envelopes`);
      await set(envelopesRef, envelopes);
      if (amounts) {
        await set(ref(this.firebase.db, `rooms/${roomCode}/initialAmounts`), amounts);
      }
      await set(ref(this.firebase.db, `roomIndex/${roomCode}/openedCount`), 0);

      if (room) {
        for (const pid of Object.keys(room.players)) {
          const playerAmountRef = ref(this.firebase.db, `rooms/${roomCode}/players/${pid}/amount`);
          await set(playerAmountRef, null);
        }
        const resetLeaderboard: LeaderboardEntry[] = Object.entries(room.players).map(([id, p]) => ({
          id,
          name: p.name,
          amount: null,
        }));
        await set(ref(this.firebase.db, `rooms/${roomCode}/leaderboard`), resetLeaderboard);
        await this.updateRoomIndexAllOpened(roomCode, false);
      }
    } catch (error) {
      if (error instanceof RoomError) throw error;

      if (error instanceof Error) {
        if (error.message.includes('permission')) {
          throw new RoomError(RoomErrorType.PERMISSION, 'Permission denied', error);
        }
        if (error.message.includes('network') || error.message.includes('offline')) {
          throw new RoomError(RoomErrorType.NETWORK, 'Network error', error);
        }
      }

      throw new RoomError(RoomErrorType.UNKNOWN, 'Failed to reset room', error);
    }
  }

  /**
   * Delete the room. Only the host (creator) can delete.
   * When called from room list, pass createdBy from the index entry to verify ownership without loading room data.
   * Removes room and roomIndex entries; clears local subscription if we were subscribed to this room.
   */
  async deleteRoom(roomCode: string, createdBy?: string): Promise<void> {
    try {
      const uid = this.auth.uid;
      if (!uid) throw new RoomError(RoomErrorType.NOT_HOST, 'Not authenticated');
      const isHost =
        createdBy !== undefined
          ? createdBy === uid
          : this.roomData()?.hostId === uid;
      if (!isHost) throw new RoomError(RoomErrorType.NOT_HOST, 'Only host can delete room');
      const roomRef = ref(this.firebase.db, `rooms/${roomCode}`);
      const indexRef = ref(this.firebase.db, `roomIndex/${roomCode}`);
      await remove(roomRef);
      await remove(indexRef);
      if (this.roomData()?.hostId === uid) this.unsubscribeRoom();
    } catch (error) {
      if (error instanceof RoomError) throw error;

      if (error instanceof Error) {
        if (error.message.includes('permission')) {
          throw new RoomError(RoomErrorType.PERMISSION, 'Permission denied', error);
        }
        if (error.message.includes('network') || error.message.includes('offline')) {
          throw new RoomError(RoomErrorType.NETWORK, 'Network error', error);
        }
      }

      throw new RoomError(RoomErrorType.UNKNOWN, 'Failed to delete room', error);
    }
  }

  /** Subscribe to room index for list page. Returns unsubscribe. */
  subscribeToRoomIndex(cb: (rooms: Record<string, RoomIndexEntry>) => void): () => void {
    const indexRef = ref(this.firebase.db, 'roomIndex');
    const unsub = onValue(
      indexRef,
      (snapshot) => {
        cb((snapshot.val() as Record<string, RoomIndexEntry>) ?? {});
      },
      (error) => {
        console.error('Room index subscription error:', error);
        cb({});
      }
    );
    return () => unsub();
  }

  private async writeRoomIndex(code: string, entry: RoomIndexEntry): Promise<void> {
    await set(ref(this.firebase.db, `roomIndex/${code}`), entry);
  }

  private async updateRoomIndexAllOpened(roomCode: string, allOpened: boolean): Promise<void> {
    const indexRef = ref(this.firebase.db, `roomIndex/${roomCode}/allOpened`);
    await set(indexRef, allOpened);
  }

  unsubscribeRoom(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    this.roomData.set(null);
  }

  /**
   * Build or normalize leaderboard from DB. If leaderboard array exists, use it; else build from players.
   * Returns entries sorted by amount desc (nulls last).
   */
  private normalizeLeaderboard(
    rawLeaderboard: unknown,
    rawPlayers: Record<string, { name?: string; amount?: number | null }>
  ): LeaderboardEntry[] {
    if (Array.isArray(rawLeaderboard) && rawLeaderboard.length > 0) {
      const entries: LeaderboardEntry[] = rawLeaderboard.map((e: { id?: string; name?: string; amount?: number | null }) => ({
        id: e.id ?? '',
        name: e.name ?? '',
        amount: e.amount != null ? Number(e.amount) : null,
      }));
      return sortLeaderboard(entries);
    }
    const fromPlayers = Object.entries(rawPlayers ?? {}).map(([id, p]) => ({
      id,
      name: p.name ?? '',
      amount: p.amount != null ? Number(p.amount) : null,
    }));
    return sortLeaderboard(fromPlayers);
  }

  private setSession(name: string, id: string): void {
    this.playerName.set(name);
    this.playerId.set(id);
    this.isViewOnly.set(false);
    sessionStorage.setItem('playerName', name);
    sessionStorage.setItem('playerId', id);
    sessionStorage.removeItem('isViewOnly');
  }

  private setSessionViewer(name: string): void {
    this.playerName.set(name);
    this.playerId.set('');
    this.isViewOnly.set(true);
    sessionStorage.setItem('playerName', name);
    sessionStorage.setItem('playerId', '');
    sessionStorage.setItem('isViewOnly', 'true');
  }

}
