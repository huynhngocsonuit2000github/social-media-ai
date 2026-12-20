import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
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
    <div class="heading">
      <h1>Activity</h1>
    </div>

    @if (errorMessage()) {
      <div class="error-banner" role="alert">
        <span>{{ errorMessage() }}</span>
        <button type="button" class="secondary" (click)="loadNotifications()">Retry</button>
      </div>
    }

    @if (loading()) {
      <app-skeleton variant="notification" [count]="3" />
    } @else {
      <section class="card">
        <div class="row spread" style="flex-wrap: wrap">
          <h2 class="title" style="margin: 0">
            Notifications<span class="notif-count-label">
              ·
              @if (unreadCount() > 0) {
                <span>{{ unreadCount() }} unread {{ unreadCount() === 1 ? 'notification' : 'notifications' }}</span>
              } @else {
                <span>All caught up</span>
              }
            </span>
          </h2>
          @if (unreadCount() > 0) {
            <button
              type="button"
              class="secondary"
              [disabled]="markingAll()"
              (click)="markAllAsRead()"
            >
              {{ markingAll() ? 'Marking...' : 'Mark all as read' }}
            </button>
          }
        </div>

        <div class="line"></div>

        @if (orderedNotifications().length === 0) {
          <app-empty-state
            title="No notifications yet"
            message="When friends react, comment, or connect with you, updates will appear here."
          />
        } @else {
          @for (item of orderedNotifications(); track item.id) {
            @if (!item.isRead) {
              <div class="row notice notification-card unread">
                <a [routerLink]="['/users', item.actorUserId]">
                  <app-avatar [name]="item.actorDisplayName || item.actorUsername" size="md" />
                </a>
                <div class="grow notification-message">
                  <strong>{{ item.actorDisplayName || item.actorUsername }}</strong>
                  {{ notificationText(item) }}
                  <div class="small">
                    <time [attr.datetime]="item.createdAtUtc">{{ item.createdAtUtc | date: 'mediumDate' }}</time>
                    · @{{ item.actorUsername }} · Unread
                  </div>
                </div>
                <button
                  type="button"
                  class="mark-read-btn"
                  aria-label="Mark as read"
                  title="Mark as read"
                  [disabled]="markingId() === item.id"
                  (click)="markAsRead(item.id)"
                >
                  <span aria-hidden="true">●</span>
                  <span class="sr-only">Mark as read</span>
                </button>
              </div>
            } @else {
              <div class="person notification-card">
                <a [routerLink]="['/users', item.actorUserId]">
                  <app-avatar [name]="item.actorDisplayName || item.actorUsername" size="lg" />
                </a>
                <div class="grow notification-message">
                  <strong>{{ item.actorDisplayName || item.actorUsername }}</strong>
                  {{ notificationText(item) }}
                  <div class="small">
                    <time [attr.datetime]="item.createdAtUtc">{{ item.createdAtUtc | date: 'mediumDate' }}</time>
                    · @{{ item.actorUsername }} · Read
                  </div>
                </div>
              </div>
            }
          }
        }
      </section>
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .notice + .notice { margin-top: 12px; }
    .mark-read-btn {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      display: grid;
      place-items: center;
      color: var(--brand-text);
      flex-shrink: 0;
    }
    .mark-read-btn:hover { background: var(--surface); }
    @media (max-width: 767px) {
      .notif-count-label {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
        border: 0;
      }
      .mark-read-btn { width: 22px; height: 28px; }
      .notification-card.notice { padding: 9px 12px; }
      .notification-message {
        font-size: 13.5px;
        line-height: 1.35;
      }
    }
  `]
})
export class NotificationsComponent implements OnInit {
  private readonly notificationService = inject(NotificationService);

  readonly notifications = signal<NotificationResponse[]>([]);
  readonly orderedNotifications = computed(() => {
    const items = this.notifications();
    return [...items].sort((a, b) => Number(a.isRead) - Number(b.isRead));
  });
  readonly unreadCount = computed(() => this.notifications().filter((n) => !n.isRead).length);
  readonly loading = signal(false);
  readonly markingId = signal<string | null>(null);
  readonly markingAll = signal(false);
  readonly errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    this.loadNotifications();
  }

  notificationText(item: NotificationResponse): string {
    const raw = item.message?.trim();
    if (raw) {
      const displayName = item.actorDisplayName?.trim();
      if (displayName && raw.startsWith(`${displayName} `)) {
        return raw.slice(displayName.length + 1);
      }
      return raw;
    }
    return item.type === 'friend_request'
      ? 'sent you a friend request.'
      : item.type === 'friend_accepted'
        ? 'accepted your friend request.'
        : 'interacted with your post.';
  }

  loadNotifications(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.notificationService.getNotifications().subscribe({
      next: (res) => {
        this.notifications.set(res.notifications);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Unable to load notifications.');
      }
    });
  }

  markAsRead(id: string): void {
    this.markingId.set(id);
    this.errorMessage.set(null);

    this.notificationService.markAsRead(id).subscribe({
      next: () => {
        this.notifications.update((current) =>
          current.map((item) => (item.id === id ? { ...item, isRead: true } : item))
        );
        this.markingId.set(null);
      },
      error: (err) => {
        this.markingId.set(null);
        this.errorMessage.set(err?.error?.message ?? 'Failed to mark notification as read.');
      }
    });
  }

  markAllAsRead(): void {
    const unread = this.notifications().filter((n) => !n.isRead);
    if (unread.length === 0) return;
    this.markingAll.set(true);
    this.errorMessage.set(null);

    forkJoin(unread.map((item) => this.notificationService.markAsRead(item.id))).subscribe({
      next: () => {
        const readSet = new Set(unread.map((u) => u.id));
        this.notifications.update((current) =>
          current.map((item) => (readSet.has(item.id) ? { ...item, isRead: true } : item))
        );
        this.markingAll.set(false);
      },
      error: (err) => {
        this.markingAll.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Failed to mark notifications as read.');
      }
    });
  }
}
