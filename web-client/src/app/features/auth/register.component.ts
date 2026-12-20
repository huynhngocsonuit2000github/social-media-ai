import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="auth-shell">
      <div class="auth-story" aria-hidden="true">
        <span class="auth-story-mark">S</span>
        <h2>Join the community.</h2>
        <p>Create your profile, connect with people you know, and control who sees every post you share.</p>
      </div>

      <section class="auth-panel" aria-labelledby="register-heading">
        <h1 id="register-heading">Create Account</h1>
        <p class="subtitle">Register a new persistent account.</p>

        @if (errorMessage()) {
          <p class="error-banner" role="alert">{{ errorMessage() }}</p>
        }

        <form (ngSubmit)="submit()">
          <label for="register-username">Username</label>
          <input
            id="register-username"
            type="text"
            name="username"
            [(ngModel)]="username"
            required
            minlength="3"
            autocomplete="username"
          />

          <label for="register-email">Email</label>
          <input
            id="register-email"
            type="email"
            name="email"
            [(ngModel)]="email"
            required
            autocomplete="email"
          />

          <label for="register-display-name">Display Name</label>
          <input
            id="register-display-name"
            type="text"
            name="displayName"
            [(ngModel)]="displayName"
            autocomplete="name"
          />

          <label for="register-avatar-url">Avatar URL (optional)</label>
          <input
            id="register-avatar-url"
            type="url"
            name="avatarUrl"
            [(ngModel)]="avatarUrl"
          />

          <label for="register-password">Password</label>
          <input
            id="register-password"
            type="password"
            name="password"
            [(ngModel)]="password"
            required
            minlength="6"
            autocomplete="new-password"
          />

          <button type="submit" class="primary" [disabled]="submitting()">
            {{ submitting() ? 'Creating account...' : 'Register' }}
          </button>
        </form>

        <p class="switch-link">
          Already have an account? <a routerLink="/login" class="accent-link">Sign in</a>
        </p>
      </section>
    </div>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
  `]
})
export class RegisterComponent {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  username = '';
  email = '';
  displayName = '';
  avatarUrl = '';
  password = '';
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  submit(): void {
    this.errorMessage.set(null);

    const username = this.username.trim();
    const email = this.email.trim();
    if (username.length < 3) {
      this.errorMessage.set('Username must be at least 3 characters.');
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.errorMessage.set('Please enter a valid email address.');
      return;
    }
    if (this.password.length < 6) {
      this.errorMessage.set('Password must be at least 6 characters.');
      return;
    }

    this.submitting.set(true);

    this.authService
      .register({
        username,
        email,
        password: this.password,
        displayName: this.displayName.trim() || undefined,
        avatarUrl: this.avatarUrl.trim() || undefined
      })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          void this.router.navigate(['/profile']);
        },
        error: (err) => {
          this.submitting.set(false);
          this.errorMessage.set(err?.error?.message ?? 'Registration failed.');
        }
      });
  }
}
