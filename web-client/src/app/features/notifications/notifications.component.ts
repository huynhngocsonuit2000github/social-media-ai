import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Subscription, catchError, forkJoin, map, of } from 'rxjs';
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
      <h1>Notifications</h1>
    </div>

    @if (errorMessage()) {
      <div class="error-banner" role="alert">
        <span>{{ errorMessage() }}</span>
        <button type="button" class="secondary" (click)="loadNotifications()">Retry</button>
      </div>
    }

    @if (loading()) {
      <div class="notif-loading-wrap">
        <div class="card notif-status-card" role="status" aria-live="polite">
          <span class="status-label">Loading notifications…</span>
        </div>
        <app-skeleton variant="notification" [count]="3" />
      </div>
    } @else {
      <section class="card notifications-card">
        <div class="notifications-head">
          <div class="notifications-title-group">
            <h2 class="title">Recent activity</h2>
            @if (orderedNotifications().length > 0 || !errorMessage()) {
              <span class="pill" [class.pill-muted]="unreadCount() === 0">
                @if (unreadCount() > 0) {
                  {{ unreadCount() }} unread {{ unreadCount() === 1 ? 'notification' : 'notifications' }}
                } @else {
                  All caught up
                }
              </span>
            }
          </div>
          @if (unreadCount() > 0) {
            <button
              type="button"
              class="secondary mark-all-btn"
              [disabled]="markingAll() || markingId() !== null"
              (click)="markAllAsRead()"
            >
              {{ markingAll() ? 'Marking...' : 'Mark all as read' }}
            </button>
          }
        </div>

        @if (orderedNotifications().length === 0) {
          @if (errorMessage()) {
            <div class="empty-error-note">
              <p class="small">Notifications could not be loaded. Use Retry above to try again.</p>
            </div>
          } @else {
            <app-empty-state
              [embedded]="true"
              title="No notifications yet"
              message="You're all caught up. When friends react, comment, or connect with you, updates will appear here."
            />
          }
        } @else {
          @if (unreadCount() === 0) {
            <div class="all-read-banner" role="status">
              <span class="all-read-title">You're up to date</span>
              <span class="small">All notifications have been read.</span>
            </div>
          }

          <div class="notification-list" role="list" aria-label="Notifications">
            @for (item of orderedNotifications(); track item.id) {
              <div
                class="notification-card"
                role="listitem"
                [class.unread]="!item.isRead"
                [class.read]="item.isRead"
              >
                <a [routerLink]="['/users', item.actorUserId]" class="notif-avatar-link" tabindex="-1" aria-hidden="true">
                  <app-avatar [name]="item.actorDisplayName || item.actorUsername" size="md" />
                </a>
                <div class="grow notification-message">
                  <div class="notif-text">
                    <strong><a [routerLink]="['/users', item.actorUserId]" class="actor-link">{{ item.actorDisplayName || item.actorUsername }}</a></strong>
                    {{ notificationText(item) }}
                  </div>
                  <div class="small notif-meta">
                    <time [attr.datetime]="item.createdAtUtc">{{ item.createdAtUtc | date: 'mediumDate' }}</time>
                    · @{{ item.actorUsername }} · {{ item.isRead ? 'Read' : 'Unread' }}
                  </div>
                </div>
                @if (!item.isRead) {
                  <button
                    type="button"
                    class="mark-read-btn"
                    title="Mark as read"
                    [disabled]="markingId() === item.id || markingAll()"
                    (click)="markAsRead(item.id)"
                  >
                    <span class="unread-dot-glyph" aria-hidden="true"></span>
                    <span class="sr-only">Mark as read</span>
                  </button>
                }
              </div>
            }
          </div>
        }
      </section>
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .notif-loading-wrap {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .notif-status-card {
      margin-bottom: 0;
      padding: 14px 19px;
    }
    .status-label {
      color: var(--muted);
      font-weight: 600;
    }
    .notifications-card {
      padding: 0;
      overflow: hidden;
    }
    .notifications-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      padding: 18px 19px;
      border-bottom: 1px solid var(--line);
    }
    .notifications-title-group {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      min-width: 0;
    }
    .notifications-head .title {
      margin: 0;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      background: var(--soft);
      color: var(--soft-text);
      border-radius: 999px;
      padding: 5px 11px;
      font-size: 12px;
      font-weight: 700;
      white-space: nowrap;
    }
    .pill.pill-muted {
      background: var(--field);
      color: var(--muted);
    }
    .mark-all-btn {
      flex-shrink: 0;
    }
    .all-read-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 12px;
      padding: 12px 19px;
      background: var(--field);
      border-bottom: 1px solid var(--line);
    }
    .all-read-title {
      font-weight: 700;
      font-size: 13.5px;
      color: var(--ink);
    }
    .empty-error-note {
      padding: 24px 19px;
      text-align: center;
    }
    .empty-error-note p {
      margin: 0;
    }
    .notification-list {
      display: flex;
      flex-direction: column;
    }
    .notification-card {
      display: flex;
      align-items: center;
      gap: 13px;
      padding: 15px 19px;
      border-bottom: 1px solid var(--line);
      border-left: 3px solid transparent;
      min-width: 0;
      transition: background-color 0.15s ease;
    }
    .notification-card:last-child {
      border-bottom: 0;
    }
    .notification-card.unread {
      background: var(--soft);
      border-left-color: var(--brand);
    }
    .notification-card.unread .notif-meta {
      color: var(--notice-muted);
    }
    .notif-avatar-link {
      display: inline-flex;
      flex-shrink: 0;
      border-radius: 50%;
    }
    .notification-message {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .notif-text {
      line-height: 1.4;
      color: var(--ink);
    }
    .actor-link:hover {
      text-decoration: underline;
    }
    .notif-meta {
      margin-top: 3px;
    }
    .mark-read-btn {
      width: 40px;
      height: 40px;
      min-width: 40px;
      min-height: 40px;
      border-radius: 50%;
      display: inline-grid;
      place-items: center;
      flex-shrink: 0;
      transition: background-color 0.15s ease;
    }
    .mark-read-btn:hover:not(:disabled) {
      background: var(--surface);
    }
    .mark-read-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .unread-dot-glyph {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--brand);
      display: block;
    }
    @media (max-width: 767px) {
      .notifications-head {
        padding: 15px;
      }
      .all-read-banner {
        padding: 11px 15px;
      }
      .notification-card {
        padding: 13px 12px 13px 15px;
        gap: 11px;
      }
      .notif-text {
        font-size: 13.5px;
        line-height: 1.38;
      }
      .mark-all-btn {
        padding: 8px 12px;
        font-size: 13px;
      }
    }
  `]
})
export class NotificationsComponent implements OnInit {
  private readonly notificationService = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  private loadRequestId = 0;
  private activeLoadSub?: Subscription;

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
    this.destroyRef.onDestroy(() => {
      this.activeLoadSub?.unsubscribe();
    });
    this.loadNotifications();
  }

  notificationText(item: NotificationResponse): string {
    const raw = item.message?.trim();
    if (raw) {
      const displayName = item.actorDisplayName?.trim();
      const username = item.actorUsername?.trim();
      if (displayName && raw.startsWith(`${displayName} `)) {
        return raw.slice(displayName.length + 1);
      }
      if (username && raw.startsWith(`${username} `)) {
        return raw.slice(username.length + 1);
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
    const requestId = ++this.loadRequestId;
    this.activeLoadSub?.unsubscribe();

    this.loading.set(true);
    this.errorMessage.set(null);

    this.activeLoadSub = this.notificationService.getNotifications().subscribe({
      next: (res) => {
        if (requestId !== this.loadRequestId) return;
        this.notifications.set(res.notifications);
        this.loading.set(false);
      },
      error: (err) => {
        if (requestId !== this.loadRequestId) return;
        // Clear stale notifications on load error so error states never fabricate content
        this.notifications.set([]);
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Unable to load notifications.');
      }
    });
  }

  markAsRead(id: string): void {
    if (this.markingAll() || this.markingId() !== null) {
      return;
    }
    this.markingId.set(id);
    this.errorMessage.set(null);

    this.notificationService
      .markAsRead(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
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
    if (unread.length === 0 || this.markingAll() || this.markingId() !== null) return;
    this.markingAll.set(true);
    this.errorMessage.set(null);

    forkJoin(
      unread.map((item) =>
        this.notificationService.markAsRead(item.id).pipe(
          map(() => ({ id: item.id, ok: true as const })),
          catchError(() => of({ id: item.id, ok: false as const }))
        )
      )
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((results) => {
      const succeeded = new Set(results.filter((r) => r.ok).map((r) => r.id));
      const failedCount = results.length - succeeded.size;

      if (succeeded.size > 0) {
        this.notifications.update((current) =>
          current.map((item) => (succeeded.has(item.id) ? { ...item, isRead: true } : item))
        );
      }
      if (failedCount > 0) {
        this.errorMessage.set(
          failedCount === results.length
            ? 'Failed to mark notifications as read.'
            : `${failedCount} ${failedCount === 1 ? 'notification' : 'notifications'} could not be marked as read. Please try again.`
        );
      }
      this.markingAll.set(false);
    });
  }
}
