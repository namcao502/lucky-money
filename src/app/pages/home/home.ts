import { Component, inject, signal, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { APP_TEXT } from '../../constants/app-text';
import { AuthService } from '../../services/auth.service';
import { RoomService, RoomError, RoomErrorType } from '../../services/room.service';

@Component({
  selector: 'app-home',
  imports: [FormsModule, RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class HomePage implements OnInit {
  private router = inject(Router);
  private auth = inject(AuthService);
  private roomService = inject(RoomService);

  protected mode = signal<'menu' | 'create'>('menu');
  protected roomName = signal('');
  protected hostName = signal('');
  protected envelopeCount = signal(16);
  protected amountsInput = signal('');
  protected error = signal('');
  protected loading = signal(false);
  protected readonly t = APP_TEXT;
  protected readonly envelopeOptions = Array.from({ length: 10 }, (_, i) => (i + 1) * 2); // 2, 4, 6, ..., 20

  protected get displayName(): string {
    return this.auth.displayName;
  }

  ngOnInit(): void {
    const name = this.auth.displayName;
    if (name) this.hostName.set(name);
  }

  selectMode(mode: 'menu' | 'create'): void {
    this.mode.set(mode);
    this.error.set('');
    if (mode === 'create' && !this.hostName()) this.hostName.set(this.auth.displayName);
  }

  async signOut(): Promise<void> {
    await this.auth.signOut();
    this.router.navigate(['/login']);
  }

  goBack(): void {
    this.mode.set('menu');
    this.error.set('');
  }

  async createRoom(): Promise<void> {
    const name = this.hostName().trim();
    const roomName = this.roomName().trim();
    if (!roomName) {
      this.error.set(this.t.home.errorEnterRoomName);
      return;
    }
    if (!name) {
      this.error.set(this.t.home.errorEnterName);
      return;
    }

    const count = this.envelopeCount();
    const raw = this.amountsInput().trim();
    let amounts: number[] | undefined;
    if (raw) {
      const parsed = raw
        .split(/[,，\s]+/)
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => !Number.isNaN(n) && n > 0);
      if (parsed.length !== count) {
        this.error.set(this.t.home.errorAmountCountMismatch(count));
        return;
      }
      if (parsed.some((n) => Number.isNaN(n) || n <= 0)) {
        this.error.set(this.t.home.errorInvalidAmount);
        return;
      }
      amounts = parsed;
    }

    this.loading.set(true);
    this.error.set('');

    try {
      const code = await this.roomService.createRoom(count, name, roomName, amounts);
      this.router.navigate(['/room', code]);
    } catch (e) {
      if (e instanceof RoomError) {
        switch (e.type) {
          case RoomErrorType.ROOM_NAME_EXISTS:
            this.error.set(this.t.home.errorRoomNameExists);
            break;
          case RoomErrorType.NETWORK:
            this.error.set('Lỗi kết nối. Vui lòng kiểm tra internet.');
            break;
          case RoomErrorType.PERMISSION:
            this.error.set('Lỗi quyền truy cập. Vui lòng đăng nhập lại.');
            break;
          case RoomErrorType.ROOM_CODE_GENERATION_FAILED:
            this.error.set('Không thể tạo mã phòng. Vui lòng thử lại.');
            break;
          default:
            this.error.set(this.t.home.errorCreateRoom);
        }
      } else {
        this.error.set(this.t.home.errorCreateRoom);
      }
      this.loading.set(false);
    }
  }

}
