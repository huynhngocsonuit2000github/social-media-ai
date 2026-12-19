import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NotificationResponse } from '../../core/models/post.models';
import { NotificationService } from '../../core/services/notification.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [CommonModule, RouterLink, SkeletonComponent, EmptyStateComponent],
  template: `
    <section class="notifications-container">
      <header class="notifications-header">
        <div>
          <h1>Notifications</h1>
          <p class="subtitle">
            @if (unreadCount() > 0) {
              {{ unreadCount() }} unread notification{{ unreadCount() === 1 ? '' : 's' }}
            } @else {
              All caught up
            }
          </p>
        </div>
        <button type="button" class="btn-secondary" (click)="loadNotifications()" [disabled]="loading()">
          {{ loading() ? 'Refreshing...' : 'Refresh' }}
        </button>
      </header>

      @if (errorMessage()) {
        <div class="error-banner" role="alert">
          {{ errorMessage() }}
        </div>
      }

      @if (loading() && notifications().length === 0) {
        <app-skeleton variant="notification" [count]="4" />
      } @else if (!errorMessage() && notifications().length === 0) {
        <app-empty-state
          title="No notifications yet"
          message="When someone comments on your posts, you will see it here."
        />
      }

      <div class="notification-list">
        @for (item of notifications(); track item.id) {
          <article class="notification-card" [class.unread]="!item.isRead">
            <div class="notification-body">
              <p class="notification-message">
                <strong>{{ item.actorDisplayName }}</strong>
                <span class="username">@{{ item.actorUsername }}</span>
                commented on your post.
              </p>
              <time class="timestamp" [attr.datetime]="item.createdAtUtc">
                {{ item.createdAtUtc | date: 'medium' }}
              </time>
            </div>
            <div class="notification-actions">
              <a routerLink="/feed" class="btn-link">View Feed</a>
              @if (!item.isRead) {
                <button
                  type="button"
                  class="btn-secondary"
                  (click)="markAsRead(item.id)"
                  [disabled]="markingId() === item.id"
                >
                  {{ markingId() === item.id ? 'Marking...' : 'Mark as read' }}
                </button>
              } @else {
                <span class="read-badge">Read</span>
              }
            </div>
          </article>
        }
      </div>
    </section>
  `,
  styles: [
    `
      .notifications-container {
        max-width: 720px;
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        gap: 1rem;
      }
      .notifications-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 1rem;
      }
      .subtitle {
        margin: 0.25rem 0 0;
        color: #64748b;
        font-size: 0.95rem;
      }
      .notification-list {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
      }
      .notification-card {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 1rem;
        padding: 1rem 1.25rem;
        border-radius: 0.75rem;
        border: 1px solid #e2e8f0;
        background: #ffffff;
      }
      .notification-card.unread {
        border-left: 4px solid #2563eb;
        background: #f8fafc;
      }
      .notification-message {
        margin: 0 0 0.25rem;
        color: #0f172a;
      }
      .username {
        color: #64748b;
        margin: 0 0.25rem;
        font-size: 0.9rem;
      }
      .timestamp {
        color: #64748b;
        font-size: 0.85rem;
      }
      .notification-actions {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        flex-shrink: 0;
      }
      .read-badge {
        color: #64748b;
        font-size: 0.85rem;
      }
      .btn-secondary {
        padding: 0.45rem 0.9rem;
        border-radius: 0.5rem;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        cursor: pointer;
      }
      .btn-link {
        color: #2563eb;
        text-decoration: none;
        font-size: 0.9rem;
      }
      .error-banner {
        padding: 0.75rem 1rem;
        border-radius: 0.5rem;
        background: #fef2f2;
        color: #b91c1c;
        border: 1px solid #fecaca;
      }
      .empty-state {
        text-align: center;
        color: #64748b;
        padding: 2rem 1rem;
      }
    `
  ]
})
export class NotificationsComponent implements OnInit {
  private readonly notificationService = inject(NotificationService);

  readonly notifications = signal<NotificationResponse[]>([]);
  readonly unreadCount = signal(0);
  readonly loading = signal(false);
  readonly markingId = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    this.loadNotifications();
  }

  loadNotifications(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.notificationService.getNotifications().subscribe({
      next: (response) => {
        this.notifications.set(response.notifications);
        this.unreadCount.set(response.unreadCount);
        this.loading.set(false);
      },
      error: (err) => {
        this.errorMessage.set(err?.error?.message ?? 'Unable to load notifications.');
        this.loading.set(false);
      }
    });
  }

  markAsRead(id: string): void {
    this.markingId.set(id);
    this.errorMessage.set(null);

    this.notificationService.markAsRead(id).subscribe({
      next: (updated) => {
        this.notifications.update((items) =>
          items.map((item) => (item.id === id ? updated : item))
        );
        this.unreadCount.set(this.notifications().filter((n) => !n.isRead).length);
        this.markingId.set(null);
      },
      error: (err) => {
        this.errorMessage.set(err?.error?.message ?? 'Unable to mark notification as read.');
        this.markingId.set(null);
      }
    });
  }
}
