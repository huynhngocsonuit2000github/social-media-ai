import { CommonModule } from '@angular/common';
import { Component, ElementRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { extractAuthErrorCode, extractAuthErrorMessage } from './auth-error.util';

interface RegisterFieldErrors {
  username?: string;
  email?: string;
  avatarUrl?: string;
  password?: string;
}

const SERVER_CODE_TO_FIELD: Record<string, { field: keyof RegisterFieldErrors; selector: string }> = {
  invalid_username: { field: 'username', selector: '#register-username' },
  invalid_email: { field: 'email', selector: '#register-email' },
  invalid_avatar_url: { field: 'avatarUrl', selector: '#register-avatar-url' },
  invalid_password: { field: 'password', selector: '#register-password' }
};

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
          <p id="register-error-banner" class="error-banner" role="alert">{{ errorMessage() }}</p>
        }

        <form (ngSubmit)="submit()" novalidate>
          <label for="register-username">Username</label>
          <input
            id="register-username"
            type="text"
            name="username"
            [(ngModel)]="username"
            (ngModelChange)="clearFieldError('username')"
            required
            minlength="3"
            autocomplete="username"
            autocapitalize="none"
            spellcheck="false"
            placeholder="your_username"
            [class.input-invalid]="!!fieldErrors().username"
            [attr.aria-invalid]="fieldErrors().username ? 'true' : null"
            [attr.aria-describedby]="fieldErrors().username ? 'register-username-error' : null"
          />
          @if (fieldErrors().username; as err) {
            <span id="register-username-error" class="field-error">{{ err }}</span>
          }

          <label for="register-email">Email</label>
          <input
            id="register-email"
            type="email"
            name="email"
            [(ngModel)]="email"
            (ngModelChange)="clearFieldError('email')"
            required
            autocomplete="email"
            autocapitalize="none"
            spellcheck="false"
            inputmode="email"
            placeholder="you@example.com"
            [class.input-invalid]="!!fieldErrors().email"
            [attr.aria-invalid]="fieldErrors().email ? 'true' : null"
            [attr.aria-describedby]="fieldErrors().email ? 'register-email-error' : null"
          />
          @if (fieldErrors().email; as err) {
            <span id="register-email-error" class="field-error">{{ err }}</span>
          }

          <label for="register-display-name">Display Name</label>
          <input
            id="register-display-name"
            type="text"
            name="displayName"
            [(ngModel)]="displayName"
            maxlength="100"
            autocomplete="name"
            placeholder="Your name"
          />

          <label for="register-avatar-url">Avatar URL (optional)</label>
          <input
            id="register-avatar-url"
            type="url"
            name="avatarUrl"
            [(ngModel)]="avatarUrl"
            (ngModelChange)="clearFieldError('avatarUrl')"
            autocapitalize="none"
            spellcheck="false"
            inputmode="url"
            placeholder="https://example.com/avatar.png"
            [class.input-invalid]="!!fieldErrors().avatarUrl"
            [attr.aria-invalid]="fieldErrors().avatarUrl ? 'true' : null"
            [attr.aria-describedby]="fieldErrors().avatarUrl ? 'register-avatar-error' : null"
          />
          @if (fieldErrors().avatarUrl; as err) {
            <span id="register-avatar-error" class="field-error">{{ err }}</span>
          }

          <label for="register-password">Password</label>
          <input
            id="register-password"
            type="password"
            name="password"
            [(ngModel)]="password"
            (ngModelChange)="clearFieldError('password')"
            required
            minlength="6"
            autocomplete="new-password"
            placeholder="At least 6 characters"
            [class.input-invalid]="!!fieldErrors().password"
            [attr.aria-invalid]="fieldErrors().password ? 'true' : null"
            [attr.aria-describedby]="fieldErrors().password ? 'register-password-error' : null"
          />
          @if (fieldErrors().password; as err) {
            <span id="register-password-error" class="field-error">{{ err }}</span>
          }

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
  private readonly hostRef = inject(ElementRef<HTMLElement>);

  username = '';
  email = '';
  displayName = '';
  avatarUrl = '';
  password = '';
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly fieldErrors = signal<RegisterFieldErrors>({});

  clearFieldError(field: keyof RegisterFieldErrors): void {
    const current = this.fieldErrors();
    if (!current[field]) {
      return;
    }
    this.fieldErrors.set({ ...current, [field]: undefined });
  }

  submit(): void {
    this.errorMessage.set(null);
    this.fieldErrors.set({});

    const username = this.username.trim();
    const email = this.email.trim();
    const avatarUrl = this.avatarUrl.trim();
    const errors: RegisterFieldErrors = {};

    if (username.length < 3) {
      errors.username = 'Username must be at least 3 characters.';
    } else if (username.length > 64) {
      errors.username = 'Username must be 64 characters or fewer.';
    }

    if (!email || email.length > 256 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (avatarUrl) {
      if (avatarUrl.length > 500 || !this.isHttpUrl(avatarUrl)) {
        errors.avatarUrl = 'Avatar URL must be a valid http(s) URL (500 characters or fewer).';
      }
    }

    if (this.password.length < 6) {
      errors.password = 'Password must be at least 6 characters.';
    }

    const firstError = errors.username ?? errors.email ?? errors.avatarUrl ?? errors.password;
    if (firstError) {
      this.fieldErrors.set(errors);
      this.errorMessage.set(firstError);
      const firstSelector = errors.username
        ? '#register-username'
        : errors.email
          ? '#register-email'
          : errors.avatarUrl
            ? '#register-avatar-url'
            : '#register-password';
      this.focusField(firstSelector);
      return;
    }

    this.submitting.set(true);

    this.authService
      .register({
        username,
        email,
        password: this.password,
        displayName: this.displayName.trim() || undefined,
        avatarUrl: avatarUrl || undefined
      })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          void this.router.navigate(['/profile']);
        },
        error: (err) => {
          this.submitting.set(false);
          const message = extractAuthErrorMessage(err, 'Registration failed.');
          this.errorMessage.set(message);
          const code = extractAuthErrorCode(err);
          const mapped = code ? SERVER_CODE_TO_FIELD[code] : undefined;
          if (mapped) {
            this.fieldErrors.set({ [mapped.field]: message });
            this.focusField(mapped.selector);
          }
        }
      });
  }

  private focusField(selector: string): void {
    const element = this.hostRef.nativeElement.querySelector(selector) as HTMLElement | null;
    element?.focus();
  }

  private isHttpUrl(value: string): boolean {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }
}
