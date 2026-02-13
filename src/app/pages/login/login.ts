import { Component, inject, signal, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { APP_TEXT } from '../../constants/app-text';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-login',
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class LoginPage implements OnInit {
  private router = inject(Router);
  private auth = inject(AuthService);

  ngOnInit(): void {
    if (this.auth.isSignedIn) this.router.navigate(['/home']);
  }

  protected readonly t = APP_TEXT;
  protected loading = signal(false);
  protected error = signal('');

  async signInWithGoogle(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      await this.auth.signInWithGoogle();
      this.router.navigate(['/home']);
    } catch {
      this.error.set(this.t.auth.signInError);
      this.loading.set(false);
    }
  }
}
