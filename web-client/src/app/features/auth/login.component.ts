import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <section class="auth-card">
      <h1>Sign In</h1>
      <p class="subtitle">Sign in with your username or email.</p>

      @if (errorMessage()) {
        <p class="error-banner" role="alert">{{ errorMessage() }}</p>
      }

      <form (ngSubmit)="submit()">
        <label>
          Username or Email
          <input
            type="text"
            name="identifier"
            [(ngModel)]="identifier"
            required
            autocomplete="username"
          />
        </label>

        <label>
          Password
          <input
            type="password"
            name="password"
            [(ngModel)]="password"
            required
            autocomplete="current-password"
          />
        </label>

        <button type="submit" [disabled]="submitting()">
          {{ submitting() ? 'Signing in...' : 'Sign In' }}
        </button>
      </form>

      <p class="switch-link">
        Need an account? <a routerLink="/register">Create one</a>
      </p>
    </section>
  `,
  styles: [`
    .auth-card {
      max-width: 420px;
      margin: 2rem auto;
      padding: 1.5rem;
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      background: var(--bg-surface);
      box-shadow: var(--shadow-sm);
    }
    label {
      display: block;
      margin-bottom: 1rem;
      font-weight: 500;
    }
    input {
      display: block;
      width: 100%;
      margin-top: 0.25rem;
      padding: 0.5rem 0.65rem;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: var(--bg-page);
      color: var(--text-primary);
      box-sizing: border-box;
    }
    button {
      width: 100%;
      padding: 0.65rem;
      border: none;
      border-radius: var(--radius-sm);
      background: var(--accent);
      color: var(--accent-text);
      font-weight: 600;
      cursor: pointer;
    }
    .error-banner {
      padding: 0.6rem;
      margin-bottom: 1rem;
      border-radius: var(--radius-sm);
      background: var(--err-bg);
      color: var(--err-text);
    }
    .switch-link {
      margin-top: 1rem;
      text-align: center;
    }
  `]
})
export class LoginComponent {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  identifier = '';
  password = '';
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  submit(): void {
    this.errorMessage.set(null);
    this.submitting.set(true);

    this.authService.login({ identifier: this.identifier, password: this.password }).subscribe({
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
