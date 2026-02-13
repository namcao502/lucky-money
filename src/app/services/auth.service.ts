import { Injectable, inject, signal, OnDestroy } from '@angular/core';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User,
  Auth,
} from 'firebase/auth';
import { FirebaseService } from './firebase.service';

@Injectable({ providedIn: 'root' })
export class AuthService implements OnDestroy {
  private firebase = inject(FirebaseService);
  private auth: Auth;
  private unsubscribe: (() => void) | null = null;

  /** Current Firebase Auth user; null if not signed in. */
  readonly user = signal<User | null>(null);

  constructor() {
    this.auth = getAuth(this.firebase.app);
    this.unsubscribe = onAuthStateChanged(this.auth, (u) => this.user.set(u));
  }

  ngOnDestroy(): void {
    this.unsubscribe?.();
  }

  async signInWithGoogle(): Promise<void> {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(this.auth, provider);
  }

  async signOut(): Promise<void> {
    await firebaseSignOut(this.auth);
  }

  get displayName(): string {
    const u = this.user();
    return u?.displayName ?? u?.email ?? '';
  }

  get uid(): string | null {
    return this.user()?.uid ?? null;
  }

  get isSignedIn(): boolean {
    return this.uid != null;
  }
}
