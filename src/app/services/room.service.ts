import { Injectable, inject, signal, OnDestroy } from '@angular/core';
import {
  ref,
  set,
  get,
  push,
  onValue,
  runTransaction,
  Unsubscribe,
} from 'firebase/database';
import { FirebaseService } from './firebase.service';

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

export interface RoomData {
  hostId: string;
  createdAt: number;
  envelopes: EnvelopeData[];
  players: Record<string, PlayerData>;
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

@Injectable({ providedIn: 'root' })
export class RoomService implements OnDestroy {
  private firebase = inject(FirebaseService);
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

  async createRoom(envelopeCount: number, hostName: string): Promise<string> {
    const code = generateRoomCode();
    const envelopes: EnvelopeData[] = Array.from({ length: envelopeCount }, (_, i) => ({
      id: i,
      amount: pickWeightedAmount(),
      isOpened: false,
      openedBy: null,
    }));

    const roomRef = ref(this.firebase.db, `rooms/${code}`);
    const existing = await get(roomRef);
    if (existing.exists()) {
      return this.createRoom(envelopeCount, hostName);
    }

    const playerId = this.generatePlayerId();

    await set(roomRef, {
      hostId: playerId,
      createdAt: Date.now(),
      envelopes,
      players: {
        [playerId]: { name: hostName, amount: null, joinedAt: Date.now() },
      },
    });

    this.setSession(hostName, playerId);
    this.isHost.set(true);

    return code;
  }

  async joinRoom(roomCode: string, name: string): Promise<boolean> {
    const roomRef = ref(this.firebase.db, `rooms/${roomCode}`);
    const snapshot = await get(roomRef);
    if (!snapshot.exists()) return false;

    const data = snapshot.val();
    const envelopes: EnvelopeData[] = data.envelopes ?? [];
    const allOpened = envelopes.length > 0 && envelopes.every((e: EnvelopeData) => e.isOpened);

    if (allOpened) {
      this.setSessionViewer(name);
      this.isHost.set(false);
      return true;
    }

    const playerId = this.generatePlayerId();
    const playerRef = ref(this.firebase.db, `rooms/${roomCode}/players/${playerId}`);
    await set(playerRef, { name, amount: null, joinedAt: Date.now() });

    this.setSession(name, playerId);
    this.isHost.set(data.hostId === playerId);

    return true;
  }

  subscribeToRoom(roomCode: string): void {
    this.unsubscribeRoom();

    const roomRef = ref(this.firebase.db, `rooms/${roomCode}`);
    this.unsubscribe = onValue(roomRef, (snapshot) => {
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
      this.roomData.set({
        hostId: data.hostId,
        createdAt: data.createdAt,
        envelopes,
        players: data.players ?? {},
      });
      this.isHost.set(data.hostId === this.playerId());
    });
  }

  async openEnvelope(roomCode: string, envelopeIndex: number, wish?: string): Promise<number | null> {
    const name = this.playerName();
    const id = this.playerId();
    const envelopeRef = ref(this.firebase.db, `rooms/${roomCode}/envelopes/${envelopeIndex}`);

    const result = await runTransaction(envelopeRef, (current) => {
      if (!current || current.isOpened) return undefined;
      return { ...current, isOpened: true, openedBy: name, wish: wish ?? null };
    });

    if (!result.committed) return null;

    const amount = result.snapshot.val().amount as number;

    const playerRef = ref(this.firebase.db, `rooms/${roomCode}/players/${id}`);
    await runTransaction(playerRef, (current) => {
      if (!current) return current;
      return { ...current, amount };
    });

    return amount;
  }

  hasCurrentPlayerOpened(): boolean {
    if (this.isViewOnly()) return true;
    const room = this.roomData();
    const name = this.playerName();
    if (!room) return false;
    return room.envelopes.some((e) => e.openedBy === name);
  }

  async resetRoom(roomCode: string, envelopeCount: number): Promise<void> {
    const envelopes: EnvelopeData[] = Array.from({ length: envelopeCount }, (_, i) => ({
      id: i,
      amount: pickWeightedAmount(),
      isOpened: false,
      openedBy: null,
    }));

    const envelopesRef = ref(this.firebase.db, `rooms/${roomCode}/envelopes`);
    await set(envelopesRef, envelopes);

    const room = this.roomData();
    if (room) {
      for (const pid of Object.keys(room.players)) {
        const playerAmountRef = ref(this.firebase.db, `rooms/${roomCode}/players/${pid}/amount`);
        await set(playerAmountRef, null);
      }
    }
  }

  unsubscribeRoom(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    this.roomData.set(null);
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

  private generatePlayerId(): string {
    return push(ref(this.firebase.db)).key!;
  }
}
