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
    <section class="auth-card">
      <h1>Create Account</h1>
      <p class="subtitle">Register a new persistent account.</p>

      @if (errorMessage()) {
        <p class="error-banner" role="alert">{{ errorMessage() }}</p>
      }

      <form (ngSubmit)="submit()">
        <label>
          Username
          <input type="text" name="username" [(ngModel)]="username" required minlength="3" />
        </label>

        <label>
          Email
          <input type="email" name="email" [(ngModel)]="email" required />
        </label>

        <label>
          Display Name
          <input type="text" name="displayName" [(ngModel)]="displayName" />
        </label>

        <label>
          Avatar URL (optional)
          <input type="url" name="avatarUrl" [(ngModel)]="avatarUrl" />
        </label>

        <label>
          Password
          <input type="password" name="password" [(ngModel)]="password" required minlength="6" />
        </label>

        <button type="submit" [disabled]="submitting()">
          {{ submitting() ? 'Creating account...' : 'Register' }}
        </button>
      </form>

      <p class="switch-link">
        Already have an account? <a routerLink="/login">Sign in</a>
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
    this.submitting.set(true);

    this.authService
      .register({
        username: this.username,
        email: this.email,
        password: this.password,
        displayName: this.displayName || undefined,
        avatarUrl: this.avatarUrl || undefined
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
