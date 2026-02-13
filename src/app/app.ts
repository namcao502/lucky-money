import { Component, inject, OnInit } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ConfettiService } from './services/confetti.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit {
  private confetti = inject(ConfettiService);

  ngOnInit(): void {
    this.confetti.startAmbientFireworks();
  }
}
