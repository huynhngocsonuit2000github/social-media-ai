import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NotificationResponse } from '../../core/models/post.models';
import { NotificationService } from '../../core/services/notification.service';
import { AvatarComponent } from '../../shared/components/avatar/avatar.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [CommonModule, RouterLink, AvatarComponent, SkeletonComponent, EmptyStateComponent],
  template: `
    <section class="social-page notifications-container">
      <header class="social-page-header notifications-header">
        <div>
          <div class="header-title-row">
            <h1>Notifications</h1>
            @if (unreadCount() > 0) {
              <span class="social-badge social-badge-accent">{{ unreadCount() }} unread</span>
            }
          </div>
          <p class="social-subtitle">
            @if (unreadCount() > 0) {
              {{ unreadCount() }} unread notification{{ unreadCount() === 1 ? '' : 's' }}
            } @else {
              All caught up
            }
          </p>
        </div>
        <button
          type="button"
          class="social-btn social-btn-secondary social-btn-sm"
          (click)="loadNotifications()"
          [disabled]="loading()"
        >
          {{ loading() ? 'Refreshing...' : 'Refresh' }}
        </button>
      </header>

      @if (errorMessage()) {
        <div class="social-banner social-banner-error" role="alert">
          {{ errorMessage() }}
        </div>
      }

      @if (loading() && notifications().length === 0) {
        <app-skeleton variant="notification" [count]="4" />
      } @else if (!errorMessage() && notifications().length === 0) {
        <app-empty-state
          title="No notifications yet"
          message="When someone comments on your posts or connects with you, you will see it here."
        />
      }

      <div class="notification-list">
        @for (item of notifications(); track item.id) {
          <article class="social-card notification-card" [class.unread]="!item.isRead">
            <div class="notification-main">
              <app-avatar [name]="item.actorDisplayName || item.actorUsername" size="md" />
              <div class="notification-body">
                <p class="notification-message">
                  <a class="actor-link" [routerLink]="['/users', item.actorUserId]">
                    {{ item.actorDisplayName }}
                  </a>
                  <span class="post-handle">&#64;{{ item.actorUsername }}</span>
                  <span> {{ formatNotificationAction(item) }}</span>
                </p>
                <time class="notification-time" [attr.datetime]="item.createdAtUtc">
                  {{ item.createdAtUtc | date: 'medium' }}
                </time>
              </div>
            </div>

            <div class="notification-actions">
              <a routerLink="/feed" class="social-btn social-btn-ghost social-btn-sm">View Feed</a>
              @if (!item.isRead) {
                <button
                  type="button"
                  class="social-btn social-btn-secondary social-btn-sm"
                  (click)="markAsRead(item.id)"
                  [disabled]="markingId() === item.id"
                >
                  {{ markingId() === item.id ? 'Marking...' : 'Mark as read' }}
                </button>
                <span class="unread-dot" aria-hidden="true"></span>
              } @else {
                <span class="social-badge read-badge">Read</span>
              }
            </div>
          </article>
        }
      </div>
    </section>
  `,
  styles: [`
    .header-title-row { display: flex; align-items: center; gap: 0.55rem; flex-wrap: wrap; }
    .notification-list { display: flex; flex-direction: column; gap: 0.75rem; }
    .notification-card { display: flex; justify-content: space-between; align-items: center; gap: 0.85rem; flex-wrap: wrap; padding: 0.95rem 1.1rem; transition: background-color 0.15s ease, border-color 0.15s ease; }
    .notification-card:hover { border-color: var(--border-strong); }
    .notification-card.unread { border-left: 4px solid var(--accent); background: var(--accent-soft); }
    .notification-main { display: flex; align-items: flex-start; gap: 0.75rem; min-width: 0; flex: 1 1 220px; }
    .notification-body { min-width: 0; }
    .notification-message { margin: 0 0 0.25rem; color: var(--text-primary); font-size: 0.94rem; overflow-wrap: anywhere; }
    .actor-link { font-weight: 700; color: var(--text-primary); margin-right: 0.25rem; }
    .actor-link:hover { text-decoration: underline; }
    .notification-time { color: var(--text-muted); font-size: 0.82rem; }
    .notification-actions { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
    .unread-dot { width: 9px; height: 9px; border-radius: var(--radius-full); background: var(--accent); flex-shrink: 0; }
    @media (max-width: 479px) { .notification-card { padding: 0.85rem; } }
  `]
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

  formatNotificationAction(item: NotificationResponse): string {
    const message = item.message?.trim() ?? '';
    if (message) {
      const displayName = item.actorDisplayName?.trim();
      if (
        displayName &&
        message.startsWith(displayName) &&
        (message.length === displayName.length || /^\s/.test(message.slice(displayName.length)))
      ) {
        const suffix = message.slice(displayName.length).trim();
        if (suffix) {
          return suffix;
        }
      }

      return message;
    }

    switch (item.type) {
      case 'friend_request':
        return 'sent you a friend request.';
      case 'friend_accepted':
        return 'accepted your friend request.';
      default:
        return 'commented on your post.';
    }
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
