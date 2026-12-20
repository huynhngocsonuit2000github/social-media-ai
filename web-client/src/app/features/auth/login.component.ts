import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="auth-shell">
      <div class="auth-story" aria-hidden="true">
        <span class="auth-story-mark">S</span>
        <h2>Connect. Share. Belong.</h2>
        <p>Keep up with friends, share updates with your chosen audience, and stay notified of every conversation.</p>
      </div>

      <section class="auth-panel" aria-labelledby="login-heading">
        <h1 id="login-heading">Sign In</h1>
        <p class="subtitle">Sign in with your username or email.</p>

        @if (sessionExpiredNotice()) {
          <p class="notice" role="status" style="margin: 0 0 14px">
            Your session expired. Please sign in again to continue.
          </p>
        }

        @if (errorMessage()) {
          <p class="error-banner" role="alert">{{ errorMessage() }}</p>
        }

        <form (ngSubmit)="submit()">
          <label for="login-identifier">Username or Email</label>
          <input
            id="login-identifier"
            type="text"
            name="identifier"
            [(ngModel)]="identifier"
            required
            autocomplete="username"
          />

          <label for="login-password">Password</label>
          <input
            id="login-password"
            type="password"
            name="password"
            [(ngModel)]="password"
            required
            autocomplete="current-password"
          />

          <button type="submit" class="primary" [disabled]="submitting()">
            {{ submitting() ? 'Signing in...' : 'Sign In' }}
          </button>
        </form>

        <p class="switch-link">
          Need an account? <a routerLink="/register" class="accent-link">Create one</a>
        </p>
      </section>
    </div>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
  `]
})
export class LoginComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute, { optional: true });

  identifier = '';
  password = '';
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly sessionExpiredNotice = signal(false);

  ngOnInit(): void {
    this.route?.queryParamMap?.subscribe((params) => {
      this.sessionExpiredNotice.set(params.get('reason') === 'session-expired');
    });
  }

  submit(): void {
    this.errorMessage.set(null);
    this.sessionExpiredNotice.set(false);

    const identifier = this.identifier.trim();
    if (!identifier || !this.password) {
      this.errorMessage.set('Please enter both your username or email and password.');
      return;
    }

    this.submitting.set(true);

    this.authService.login({ identifier, password: this.password }).subscribe({
      next: () => {
        this.submitting.set(false);
        void this.router.navigate(['/profile']);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Invalid username/email or password.');
      }
    });
  }
}
