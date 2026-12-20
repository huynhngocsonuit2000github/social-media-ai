import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { extractAuthErrorMessage } from './auth-error.util';

interface LoginFieldErrors {
  identifier?: string;
  password?: string;
}

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="auth-shell">
      <div class="auth-story" aria-hidden="true">
        <span class="auth-story-mark">S</span>
        <h2>Connect.<br />Share.<br />Belong.</h2>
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
          <p id="login-error-banner" class="error-banner" role="alert">{{ errorMessage() }}</p>
        }

        <form (ngSubmit)="submit()" novalidate>
          <label for="login-identifier">Username or Email</label>
          <input
            id="login-identifier"
            type="text"
            name="identifier"
            [(ngModel)]="identifier"
            (ngModelChange)="clearFieldError('identifier')"
            required
            autocomplete="username"
            autocapitalize="none"
            spellcheck="false"
            placeholder="you@example.com"
            [class.input-invalid]="!!fieldErrors().identifier"
            [attr.aria-invalid]="fieldErrors().identifier ? 'true' : null"
            [attr.aria-describedby]="fieldErrors().identifier ? 'login-identifier-error' : null"
          />
          @if (fieldErrors().identifier; as err) {
            <span id="login-identifier-error" class="field-error">{{ err }}</span>
          }

          <label for="login-password">Password</label>
          <input
            id="login-password"
            type="password"
            name="password"
            [(ngModel)]="password"
            (ngModelChange)="clearFieldError('password')"
            required
            autocomplete="current-password"
            placeholder="Enter your password"
            [class.input-invalid]="!!fieldErrors().password"
            [attr.aria-invalid]="fieldErrors().password ? 'true' : null"
            [attr.aria-describedby]="fieldErrors().password ? 'login-password-error' : null"
          />
          @if (fieldErrors().password; as err) {
            <span id="login-password-error" class="field-error">{{ err }}</span>
          }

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
  private readonly hostRef = inject(ElementRef<HTMLElement>);

  identifier = '';
  password = '';
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly fieldErrors = signal<LoginFieldErrors>({});
  readonly sessionExpiredNotice = signal(false);

  ngOnInit(): void {
    this.route?.queryParamMap?.subscribe((params) => {
      this.sessionExpiredNotice.set(params.get('reason') === 'session-expired');
    });
  }

  clearFieldError(field: keyof LoginFieldErrors): void {
    const current = this.fieldErrors();
    if (!current[field]) {
      return;
    }
    this.fieldErrors.set({ ...current, [field]: undefined });
  }

  submit(): void {
    this.errorMessage.set(null);
    this.fieldErrors.set({});
    this.sessionExpiredNotice.set(false);

    const identifier = this.identifier.trim();
    const errors: LoginFieldErrors = {};
    if (!identifier) {
      errors.identifier = 'Username or email is required.';
    }
    if (!this.password) {
      errors.password = 'Password is required.';
    }
    if (errors.identifier || errors.password) {
      this.fieldErrors.set(errors);
      this.errorMessage.set('Please enter both your username or email and password.');
      this.focusField(errors.identifier ? '#login-identifier' : '#login-password');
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
        this.errorMessage.set(extractAuthErrorMessage(err, 'Invalid username/email or password.'));
      }
    });
  }

  private focusField(selector: string): void {
    const element = this.hostRef.nativeElement.querySelector(selector) as HTMLElement | null;
    element?.focus();
  }
}
