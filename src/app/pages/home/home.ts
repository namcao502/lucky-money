import { Component, inject, signal, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { RoomService } from '../../services/room.service';

const LAST_ROOM_CODE_KEY = 'luckMoneyLastRoomCode';

@Component({
  selector: 'app-home',
  imports: [FormsModule],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class HomePage implements OnInit {
  private router = inject(Router);
  private roomService = inject(RoomService);

  protected mode = signal<'menu' | 'create' | 'join'>('menu');
  protected hostName = signal('');
  protected envelopeCount = signal(16);
  protected joinCode = signal('');
  protected joinName = signal('');
  protected error = signal('');
  protected loading = signal(false);

  ngOnInit(): void {
    const last = localStorage.getItem(LAST_ROOM_CODE_KEY);
    if (last) this.joinCode.set(last);
  }

  selectMode(mode: 'create' | 'join'): void {
    this.mode.set(mode);
    this.error.set('');
  }

  private saveLastRoomCode(code: string): void {
    if (code) localStorage.setItem(LAST_ROOM_CODE_KEY, code);
  }

  goBack(): void {
    this.mode.set('menu');
    this.error.set('');
  }

  async createRoom(): Promise<void> {
    const name = this.hostName().trim();
    if (!name) {
      this.error.set('Vui long nhap ten cua ban');
      return;
    }

    this.loading.set(true);
    this.error.set('');

    try {
      const code = await this.roomService.createRoom(this.envelopeCount(), name);
      this.saveLastRoomCode(code);
      this.router.navigate(['/room', code]);
    } catch {
      this.error.set('Khong the tao phong. Vui long thu lai.');
      this.loading.set(false);
    }
  }

  async joinRoom(): Promise<void> {
    const code = this.joinCode().trim().toUpperCase();
    const name = this.joinName().trim();

    if (!code || !name) {
      this.error.set('Vui long nhap ma phong va ten');
      return;
    }

    this.loading.set(true);
    this.error.set('');

    try {
      const success = await this.roomService.joinRoom(code, name);
      if (success) {
        this.saveLastRoomCode(code);
        this.router.navigate(['/room', code]);
      } else {
        this.error.set('Khong tim thay phong. Kiem tra lai ma phong.');
        this.loading.set(false);
      }
    } catch {
      this.error.set('Khong the vao phong. Vui long thu lai.');
      this.loading.set(false);
    }
  }
}
