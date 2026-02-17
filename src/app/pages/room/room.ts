import { Component, inject, computed, OnInit, OnDestroy, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { EnvelopeComponent } from '../../components/envelope/envelope';
import { APP_TEXT } from '../../constants/app-text';
import { getRandomTetWish } from '../../constants/tet-wishes';
import { ConfettiService } from '../../services/confetti.service';
import { RoomService, RoomError, RoomErrorType } from '../../services/room.service';

@Component({
  selector: 'app-room',
  imports: [EnvelopeComponent],
  templateUrl: './room.html',
  styleUrl: './room.scss',
})
export class RoomPage implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private confetti = inject(ConfettiService);
  protected roomService = inject(RoomService);

  protected roomCode = '';
  protected myAmount = signal<number | null>(null);
  /** Random Tet wish shown in the result banner (set when envelope is opened). */
  protected resultWish = signal<string>('');
  /** When true, the result popup is hidden (user closed it). */
  protected resultPopupDismissed = signal(false);
  protected copied = signal(false);
  protected error = signal('');
  protected resetError = signal('');

  protected readonly t = APP_TEXT;
  protected room = this.roomService.roomData;
  protected playerName = this.roomService.playerName;
  protected isHost = this.roomService.isHost;

  protected hasOpened = computed(() => this.roomService.hasCurrentPlayerOpened());

  protected envelopes = computed(() => this.room()?.envelopes ?? []);

  /** Leaderboard from DB when present; else derived from players. Items have id for stable track. */
  protected players = computed(() => {
    const room = this.room();
    if (!room) return [];
    if (room.leaderboard?.length) {
      return room.leaderboard.map((e) => ({ id: e.id, name: e.name, amount: e.amount }));
    }
    return Object.entries(room.players)
      .sort(([, a], [, b]) => (b.amount ?? 0) - (a.amount ?? 0))
      .map(([id, p]) => ({ id, name: p.name, amount: p.amount }));
  });

  protected openedCount = computed(() =>
    this.envelopes().filter((e) => e.isOpened).length
  );

  protected allOpened = computed(() => {
    const envs = this.envelopes();
    return envs.length > 0 && envs.every((e) => e.isOpened);
  });

  ngOnInit(): void {
    this.roomCode = this.route.snapshot.paramMap.get('code') ?? '';
    if (!this.roomCode) {
      this.router.navigate(['/']);
      return;
    }
    // Subscribe first; RoomService will rehydrate session if user is already in room (so leaderboard shows their amount when accessing later)
    this.roomService.subscribeToRoom(this.roomCode);
  }

  ngOnDestroy(): void {
    this.roomService.unsubscribeRoom();
  }

  async onEnvelopeOpened(envelopeIndex: number): Promise<void> {
    if (this.hasOpened()) return;

    this.error.set('');
    try {
      const wish = getRandomTetWish();
      const amount = await this.roomService.openEnvelope(this.roomCode, envelopeIndex, wish);
      if (amount !== null) {
        this.myAmount.set(amount);
        this.resultWish.set(wish);
        this.resultPopupDismissed.set(false);
      }
    } catch (e) {
      if (e instanceof RoomError) {
        switch (e.type) {
          case RoomErrorType.NETWORK:
            this.error.set('Lỗi kết nối. Vui lòng thử lại.');
            break;
          case RoomErrorType.PERMISSION:
            this.error.set('Lỗi quyền truy cập.');
            break;
          default:
            this.error.set('Không thể mở bao lì xì. Vui lòng thử lại.');
        }
      } else {
        this.error.set('Không thể mở bao lì xì. Vui lòng thử lại.');
      }
    }
  }

  async resetRoom(): Promise<void> {
    this.resetError.set('');
    try {
      const count = this.envelopes().length || 16;
      await this.roomService.resetRoom(this.roomCode, count);
      this.myAmount.set(null);
      this.resultWish.set('');
      this.resultPopupDismissed.set(false);
    } catch (e) {
      if (e instanceof RoomError) {
        switch (e.type) {
          case RoomErrorType.NETWORK:
            this.resetError.set('Lỗi kết nối. Vui lòng thử lại.');
            break;
          case RoomErrorType.PERMISSION:
            this.resetError.set('Bạn không có quyền reset phòng.');
            break;
          default:
            this.resetError.set('Không thể reset phòng. Vui lòng thử lại.');
        }
      } else {
        this.resetError.set('Không thể reset phòng. Vui lòng thử lại.');
      }
    }
  }

  closeResultPopup(): void {
    this.resultPopupDismissed.set(true);
  }

  copyRoomCode(): void {
    navigator.clipboard.writeText(this.roomCode);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 2000);
  }

  goHome(): void {
    this.router.navigate(['/']);
  }

  protected formatVND(amount: number | null): string {
    if (amount === null) return this.t.room.amountPlaceholder;
    return amount.toLocaleString('vi-VN');
  }
}
