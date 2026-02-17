import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { APP_TEXT } from '../../constants/app-text';
import { AuthService } from '../../services/auth.service';
import { RoomService, RoomIndexEntry, RoomError, RoomErrorType } from '../../services/room.service';

@Component({
  selector: 'app-room-list',
  templateUrl: './room-list.html',
  styleUrl: './room-list.scss',
})
export class RoomListPage implements OnInit, OnDestroy {
  private router = inject(Router);
  private auth = inject(AuthService);
  private roomService = inject(RoomService);

  protected readonly t = APP_TEXT;
  protected rooms = signal<{ code: string; entry: RoomIndexEntry }[]>([]);
  protected loading = signal<string | null>(null);
  protected deletingCode = signal<string | null>(null);
  /** When set, shows the delete-confirm modal for that room. */
  protected pendingDelete = signal<{ code: string; entry: RoomIndexEntry } | null>(null);
  protected error = signal('');
  private unsubscribe: (() => void) | null = null;

  protected isMyRoom(entry: RoomIndexEntry): boolean {
    return this.auth.uid === entry.createdBy;
  }

  ngOnInit(): void {
    this.unsubscribe = this.roomService.subscribeToRoomIndex((index) => {
      const list = Object.entries(index).map(([code, entry]) => ({
        code,
        entry: entry as RoomIndexEntry,
      }));
      list.sort((a, b) => b.entry.createdAt - a.entry.createdAt);
      this.rooms.set(list);
    });
  }

  ngOnDestroy(): void {
    this.unsubscribe?.();
  }

  async joinRoom(code: string): Promise<void> {
    const name = this.auth.displayName;
    if (!name) return;
    this.loading.set(code);
    this.error.set('');
    try {
      const success = await this.roomService.joinRoom(code, name);
      if (success) {
        this.router.navigate(['/room', code]);
      } else {
        this.error.set('Không tìm thấy phòng.');
      }
    } catch (e) {
      if (e instanceof RoomError) {
        switch (e.type) {
          case RoomErrorType.NOT_FOUND:
            this.error.set('Không tìm thấy phòng.');
            break;
          case RoomErrorType.NETWORK:
            this.error.set('Lỗi kết nối. Vui lòng thử lại.');
            break;
          default:
            this.error.set('Không thể vào phòng. Vui lòng thử lại.');
        }
      } else {
        this.error.set('Không thể vào phòng. Vui lòng thử lại.');
      }
    } finally {
      this.loading.set(null);
    }
  }

  openDeleteConfirm(code: string, entry: RoomIndexEntry): void {
    this.pendingDelete.set({ code, entry });
  }

  closeDeleteConfirm(): void {
    this.pendingDelete.set(null);
  }

  async confirmDelete(): Promise<void> {
    const pending = this.pendingDelete();
    if (!pending) return;
    this.deletingCode.set(pending.code);
    this.pendingDelete.set(null);
    this.error.set('');
    try {
      await this.roomService.deleteRoom(pending.code, pending.entry.createdBy);
    } catch (e) {
      if (e instanceof RoomError) {
        switch (e.type) {
          case RoomErrorType.NOT_HOST:
            this.error.set('Chỉ chủ phòng mới có thể xóa.');
            break;
          case RoomErrorType.NETWORK:
            this.error.set('Lỗi kết nối. Vui lòng thử lại.');
            break;
          default:
            this.error.set('Không thể xóa phòng. Vui lòng thử lại.');
        }
      } else {
        this.error.set('Không thể xóa phòng. Vui lòng thử lại.');
      }
    } finally {
      this.deletingCode.set(null);
    }
  }

  goHome(): void {
    this.router.navigate(['/home']);
  }
}
