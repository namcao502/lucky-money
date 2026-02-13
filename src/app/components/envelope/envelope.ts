import { Component, input, output, signal, inject } from '@angular/core';
import { APP_TEXT } from '../../constants/app-text';
import { ConfettiService } from '../../services/confetti.service';
import { EnvelopeData } from '../../services/room.service';

@Component({
  selector: 'app-envelope',
  templateUrl: './envelope.html',
  styleUrl: './envelope.scss',
})
export class EnvelopeComponent {
  private confetti = inject(ConfettiService);

  data = input.required<EnvelopeData>();
  disabled = input(false);
  opened = output<number>();

  protected isFlipping = signal(false);
  protected readonly t = APP_TEXT;

  open(event: MouseEvent): void {
    if (this.data().isOpened || this.isFlipping() || this.disabled()) return;

    this.isFlipping.set(true);
    this.confetti.burst(event.clientX, event.clientY);

    setTimeout(() => {
      this.opened.emit(this.data().id);
      this.isFlipping.set(false);
    }, 600);
  }

  protected formatAmount(amount: number): string {
    if (amount >= 1000) {
      return amount / 1000 + 'K';
    }
    return String(amount);
  }
}
