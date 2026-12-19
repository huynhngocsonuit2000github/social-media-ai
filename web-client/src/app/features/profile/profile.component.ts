import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="profile-card">
      <div class="profile-header">
        <h1>Account &amp; Profile</h1>
        <button type="button" class="logout-btn" (click)="logout()">Log Out</button>
      </div>

      @if (authService.currentUser(); as user) {
        <div class="identity-summary">
          @if (user.avatarUrl) {
            <img class="avatar" [src]="user.avatarUrl" [alt]="user.displayName" />
          }
          <div>
            <p><strong>Username:</strong> {{ user.username }}</p>
            <p><strong>Email:</strong> {{ user.email }}</p>
          </div>
        </div>
      }

      @if (statusMessage()) {
        <p class="status-banner">{{ statusMessage() }}</p>
      }
      @if (errorMessage()) {
        <p class="error-banner" role="alert">{{ errorMessage() }}</p>
      }

      <form (ngSubmit)="saveProfile()">
        <label>
          Display Name
          <input type="text" name="displayName" [(ngModel)]="displayName" required maxlength="100" />
        </label>

        <label>
          Avatar URL
          <input type="url" name="avatarUrl" [(ngModel)]="avatarUrl" maxlength="500" />
        </label>

        <button type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving...' : 'Save Profile' }}
        </button>
      </form>
    </section>
  `,
  styles: [`
    .profile-card {
      max-width: 540px;
      margin: 2rem auto;
      padding: 1.5rem;
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      background: var(--bg-surface);
      box-shadow: var(--shadow-sm);
    }
    .profile-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 1rem;
    }
    .identity-summary {
      display: flex;
      gap: 1rem;
      align-items: center;
      margin-bottom: 1.25rem;
      padding: 0.75rem;
      background: var(--bg-subtle);
      border-radius: var(--radius-sm);
    }
    .avatar {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      object-fit: cover;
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
    button[type="submit"] {
      padding: 0.6rem 1.2rem;
      border: none;
      border-radius: 4px;
      background: #0f172a;
      color: #fff;
      font-weight: 600;
      cursor: pointer;
    }
    .logout-btn {
      padding: 0.45rem 0.9rem;
      border: 1px solid #94a3b8;
      border-radius: 4px;
      background: #fff;
      cursor: pointer;
    }
    .status-banner {
      padding: 0.6rem;
      margin-bottom: 1rem;
      border-radius: 4px;
      background: #dcfce7;
      color: #166534;
    }
    .error-banner {
      padding: 0.6rem;
      margin-bottom: 1rem;
      border-radius: 4px;
      background: #fee2e2;
      color: #991b1b;
    }
  `]
})
export class ProfileComponent implements OnInit {
  readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  displayName = '';
  avatarUrl = '';
  readonly saving = signal(false);
  readonly statusMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    const current = this.authService.currentUser();
    if (current) {
      this.displayName = current.displayName;
      this.avatarUrl = current.avatarUrl ?? '';
    }

    this.authService.loadMe().subscribe({
      next: (user) => {
        this.displayName = user.displayName;
        this.avatarUrl = user.avatarUrl ?? '';
      },
      error: () => {
        this.authService.logout();
        void this.router.navigate(['/login']);
      }
    });
  }

  saveProfile(): void {
    this.statusMessage.set(null);
    this.errorMessage.set(null);
    this.saving.set(true);

    this.authService
      .updateProfile({
        displayName: this.displayName,
        avatarUrl: this.avatarUrl || null
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.statusMessage.set('Profile updated.');
        },
        error: (err) => {
          this.saving.set(false);
          this.errorMessage.set(err?.error?.message ?? 'Failed to update profile.');
        }
      });
  }

  logout(): void {
    this.authService.logout();
    void this.router.navigate(['/login']);
  }
}
