import { Component, inject, computed, OnInit, OnDestroy, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { EnvelopeComponent } from '../../components/envelope/envelope';
import { getRandomTetWish } from '../../constants/tet-wishes';
import { ConfettiService } from '../../services/confetti.service';
import { RoomService } from '../../services/room.service';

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

  protected room = this.roomService.roomData;
  protected playerName = this.roomService.playerName;
  protected isHost = this.roomService.isHost;

  protected hasOpened = computed(() => this.roomService.hasCurrentPlayerOpened());

  protected envelopes = computed(() => this.room()?.envelopes ?? []);

  protected players = computed(() => {
    const room = this.room();
    if (!room) return [];
    return Object.values(room.players)
      .sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0));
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
    if (!this.roomCode || !this.roomService.playerName()) {
      this.router.navigate(['/']);
      return;
    }
    this.roomService.subscribeToRoom(this.roomCode);
  }

  ngOnDestroy(): void {
    this.confetti.stop();
    this.roomService.unsubscribeRoom();
  }

  async onEnvelopeOpened(envelopeIndex: number): Promise<void> {
    if (this.hasOpened()) return;

    const wish = getRandomTetWish();
    const amount = await this.roomService.openEnvelope(this.roomCode, envelopeIndex, wish);
    if (amount !== null) {
      this.myAmount.set(amount);
      this.resultWish.set(wish);
      this.resultPopupDismissed.set(false);
    }
  }

  async resetRoom(): Promise<void> {
    const count = this.envelopes().length || 16;
    await this.roomService.resetRoom(this.roomCode, count);
    this.myAmount.set(null);
    this.resultWish.set('');
    this.resultPopupDismissed.set(false);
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
    if (amount === null) return '---';
    return amount.toLocaleString('vi-VN');
  }
}
