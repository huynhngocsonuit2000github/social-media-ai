import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FriendUserResponse } from '../../core/models/friend.models';
import { FriendService } from '../../core/services/friend.service';
import { AvatarComponent } from '../../shared/components/avatar/avatar.component';

@Component({
  selector: 'app-friends',
  standalone: true,
  imports: [CommonModule, RouterLink, AvatarComponent],
  template: `
    <section class="friends-page">
      <header class="friends-header">
        <div>
          <h1>Friends</h1>
          <p class="subtitle">Manage your connections and pending friend requests.</p>
        </div>
        <button type="button" class="refresh-btn" (click)="loadAll()" [disabled]="loading()">
          {{ loading() ? 'Refreshing...' : 'Refresh' }}
        </button>
      </header>

      @if (errorMessage()) {
        <p class="error-banner" role="alert">{{ errorMessage() }}</p>
      }

      @if (loading()) {
        <div class="panel">
          <p class="muted-text">Loading friends and requests...</p>
        </div>
      } @else {
        <section class="panel" aria-label="Incoming friend requests">
          <h2>Incoming Requests ({{ incoming().length }})</h2>
          @if (incoming().length === 0) {
            <p class="muted-text">No incoming friend requests.</p>
          } @else {
            <ul class="user-list">
              @for (item of incoming(); track item.friendshipId) {
                <li class="user-row">
                  <a class="user-info" [routerLink]="['/users', item.userId]">
                    <app-avatar [src]="item.avatarUrl" [name]="item.displayName" size="sm" />
                    <div>
                      <span class="display-name">{{ item.displayName }}</span>
                      <span class="username">&#64;{{ item.username }}</span>
                    </div>
                  </a>
                  <div class="row-actions">
                    <button
                      type="button"
                      class="primary-btn"
                      [disabled]="busyUserId() === item.userId"
                      (click)="accept(item.userId)"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      class="secondary-btn"
                      [disabled]="busyUserId() === item.userId"
                      (click)="reject(item.userId)"
                    >
                      Reject
                    </button>
                  </div>
                </li>
              }
            </ul>
          }
        </section>

        <section class="panel" aria-label="Outgoing friend requests">
          <h2>Sent Requests ({{ outgoing().length }})</h2>
          @if (outgoing().length === 0) {
            <p class="muted-text">No pending sent requests.</p>
          } @else {
            <ul class="user-list">
              @for (item of outgoing(); track item.friendshipId) {
                <li class="user-row">
                  <a class="user-info" [routerLink]="['/users', item.userId]">
                    <app-avatar [src]="item.avatarUrl" [name]="item.displayName" size="sm" />
                    <div>
                      <span class="display-name">{{ item.displayName }}</span>
                      <span class="username">&#64;{{ item.username }}</span>
                    </div>
                  </a>
                  <div class="row-actions">
                    <button
                      type="button"
                      class="secondary-btn"
                      [disabled]="busyUserId() === item.userId"
                      (click)="cancel(item.userId)"
                    >
                      Cancel Request
                    </button>
                  </div>
                </li>
              }
            </ul>
          }
        </section>

        <section class="panel" aria-label="Accepted friends">
          <h2>Your Friends ({{ friends().length }})</h2>
          @if (friends().length === 0) {
            <p class="muted-text">You have not added any friends yet.</p>
          } @else {
            <ul class="user-list">
              @for (friend of friends(); track friend.friendshipId) {
                <li class="user-row">
                  <a class="user-info" [routerLink]="['/users', friend.userId]">
                    <app-avatar [src]="friend.avatarUrl" [name]="friend.displayName" size="sm" />
                    <div>
                      <span class="display-name">{{ friend.displayName }}</span>
                      <span class="username">&#64;{{ friend.username }}</span>
                    </div>
                  </a>
                  <div class="row-actions">
                    <button
                      type="button"
                      class="danger-btn"
                      [disabled]="busyUserId() === friend.userId"
                      (click)="unfriend(friend.userId)"
                    >
                      Unfriend
                    </button>
                  </div>
                </li>
              }
            </ul>
          }
        </section>
      }
    </section>
  `,
  styles: [`
    .friends-page {
      display: grid;
      gap: 1rem;
    }

    .friends-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      flex-wrap: wrap;
    }

    .friends-header h1 {
      margin: 0;
      font-size: 1.5rem;
    }

    .subtitle {
      margin: 0.25rem 0 0;
      color: var(--text-muted, #64748b);
    }

    .panel {
      background: var(--surface-card, #ffffff);
      border: 1px solid var(--border-subtle, #e2e8f0);
      border-radius: 12px;
      padding: 1rem 1.25rem;
    }

    .panel h2 {
      margin: 0 0 0.75rem;
      font-size: 1.1rem;
    }

    .user-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.75rem;
    }

    .user-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem;
      flex-wrap: wrap;
      padding: 0.6rem 0.75rem;
      border: 1px solid var(--border-subtle, #e2e8f0);
      border-radius: 10px;
    }

    .user-info {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      text-decoration: none;
      color: inherit;
    }

    .display-name {
      display: block;
      font-weight: 600;
    }

    .username {
      display: block;
      font-size: 0.875rem;
      color: var(--text-muted, #64748b);
    }

    .row-actions {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
    }

    button {
      border-radius: 8px;
      padding: 0.45rem 0.85rem;
      font-weight: 600;
      cursor: pointer;
      border: 1px solid transparent;
    }

    .primary-btn {
      background: var(--accent, #2563eb);
      color: #ffffff;
    }

    .secondary-btn,
    .refresh-btn {
      background: transparent;
      border-color: var(--border-subtle, #cbd5e1);
      color: inherit;
    }

    .danger-btn {
      background: transparent;
      border-color: #ef4444;
      color: #ef4444;
    }

    .muted-text {
      color: var(--text-muted, #64748b);
      margin: 0;
    }

    .error-banner {
      color: #b91c1c;
      background: #fee2e2;
      padding: 0.75rem 1rem;
      border-radius: 8px;
      margin: 0;
    }
  `]
})
export class FriendsComponent implements OnInit {
  private readonly friendService = inject(FriendService);

  readonly friends = signal<FriendUserResponse[]>([]);
  readonly incoming = signal<FriendUserResponse[]>([]);
  readonly outgoing = signal<FriendUserResponse[]>([]);
  readonly loading = signal(true);
  readonly busyUserId = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.friendService.getFriends().subscribe({
      next: (res) => {
        this.friends.set(res.friends);
        this.loadRequests();
      },
      error: () => {
        this.errorMessage.set('Unable to load friends.');
        this.loading.set(false);
      }
    });
  }

  private loadRequests(): void {
    this.friendService.getPendingRequests().subscribe({
      next: (res) => {
        this.incoming.set(res.incoming);
        this.outgoing.set(res.outgoing);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('Unable to load pending friend requests.');
        this.loading.set(false);
      }
    });
  }

  accept(userId: string): void {
    this.busyUserId.set(userId);
    this.friendService.acceptRequest(userId).subscribe({
      next: () => {
        this.busyUserId.set(null);
        this.loadAll();
      },
      error: () => {
        this.errorMessage.set('Failed to accept friend request.');
        this.busyUserId.set(null);
      }
    });
  }

  reject(userId: string): void {
    this.busyUserId.set(userId);
    this.friendService.rejectRequest(userId).subscribe({
      next: () => {
        this.busyUserId.set(null);
        this.loadAll();
      },
      error: () => {
        this.errorMessage.set('Failed to reject friend request.');
        this.busyUserId.set(null);
      }
    });
  }

  cancel(userId: string): void {
    this.busyUserId.set(userId);
    this.friendService.cancelRequest(userId).subscribe({
      next: () => {
        this.busyUserId.set(null);
        this.loadAll();
      },
      error: () => {
        this.errorMessage.set('Failed to cancel friend request.');
        this.busyUserId.set(null);
      }
    });
  }

  unfriend(userId: string): void {
    this.busyUserId.set(userId);
    this.friendService.unfriend(userId).subscribe({
      next: () => {
        this.busyUserId.set(null);
        this.loadAll();
      },
      error: () => {
        this.errorMessage.set('Failed to unfriend user.');
        this.busyUserId.set(null);
      }
    });
  }
}
