import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FriendUserResponse } from '../../core/models/friend.models';
import { FriendService } from '../../core/services/friend.service';
import { AvatarComponent } from '../../shared/components/avatar/avatar.component';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';

@Component({
  selector: 'app-friends',
  standalone: true,
  imports: [CommonModule, RouterLink, AvatarComponent, SkeletonComponent],
  template: `
    <div class="heading">
      <h1>Friends</h1>
    </div>

    @if (errorMessage()) {
      <div class="error-banner" role="alert">
        <span>{{ errorMessage() }}</span>
        <button type="button" class="secondary" (click)="loadAll()">Retry</button>
      </div>
    }

    @if (loading()) {
      <app-skeleton variant="card" [count]="3" />
    } @else {
      <section class="card" aria-label="Incoming friend requests">
        <div class="section-head">
          <h2 class="title">Incoming requests · {{ incoming().length }}</h2>
        </div>
        @if (incoming().length === 0) {
          <div class="empty-state-box">
            <p class="small">No incoming friend requests.</p>
          </div>
        } @else {
          <div class="friend-grid">
            @for (req of incoming(); track req.friendshipId) {
              <article class="friend-card">
                <a class="friend-avatar-link" [routerLink]="['/users', req.userId]">
                  <app-avatar [src]="req.avatarUrl" [name]="req.displayName || req.username" size="lg" />
                </a>
                <div class="friend-info">
                  <div class="name">
                    <a [routerLink]="['/users', req.userId]">{{ req.displayName || req.username }}</a>
                  </div>
                  <div class="small friend-handle">@{{ req.username }}</div>
                </div>
                <div class="friend-card-actions">
                  <button
                    type="button"
                    class="primary"
                    [disabled]="busyUserId() === req.userId"
                    (click)="accept(req.userId)"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    class="secondary"
                    [disabled]="busyUserId() === req.userId"
                    (click)="reject(req.userId)"
                  >
                    Reject
                  </button>
                </div>
              </article>
            }
          </div>
        }
      </section>

      <section class="card" aria-label="Accepted friends">
        <div class="section-head">
          <h2 class="title">Your friends · {{ friends().length }}</h2>
        </div>
        @if (friends().length === 0) {
          <div class="empty-state-box">
            <p class="small">You have not added any friends yet.</p>
          </div>
        } @else {
          <div class="friend-grid">
            @for (friend of friends(); track friend.friendshipId) {
              <article class="friend-card friend-row">
                <a class="friend-avatar-link" [routerLink]="['/users', friend.userId]">
                  <app-avatar [src]="friend.avatarUrl" [name]="friend.displayName || friend.username" size="lg" />
                </a>
                <div class="friend-info">
                  <div class="name">
                    <a [routerLink]="['/users', friend.userId]">{{ friend.displayName || friend.username }}</a>
                  </div>
                  <div class="small friend-handle">@{{ friend.username }}</div>
                </div>
                <div class="friend-card-actions">
                  <a class="secondary btn-link" [routerLink]="['/users', friend.userId]">View profile</a>
                  <button
                    type="button"
                    class="ghost unfriend-btn"
                    aria-label="Unfriend"
                    title="Unfriend"
                    [disabled]="busyUserId() === friend.userId"
                    (click)="unfriend(friend.userId)"
                  >
                    Unfriend
                  </button>
                </div>
              </article>
            }
          </div>
        }
      </section>

      <section class="card" aria-label="Outgoing friend requests">
        <div class="section-head">
          <h2 class="title">Sent requests · {{ outgoing().length }}</h2>
        </div>
        @if (outgoing().length === 0) {
          <div class="empty-state-box">
            <p class="small">No pending sent requests.</p>
          </div>
        } @else {
          <div class="friend-grid">
            @for (req of outgoing(); track req.friendshipId) {
              <article class="friend-card">
                <a class="friend-avatar-link" [routerLink]="['/users', req.userId]">
                  <app-avatar [src]="req.avatarUrl" [name]="req.displayName || req.username" size="lg" />
                </a>
                <div class="friend-info">
                  <div class="name">
                    <a [routerLink]="['/users', req.userId]">{{ req.displayName || req.username }}</a>
                  </div>
                  <div class="small friend-handle">@{{ req.username }}</div>
                </div>
                <div class="friend-card-actions">
                  <button
                    type="button"
                    class="secondary"
                    [disabled]="busyUserId() === req.userId"
                    (click)="cancel(req.userId)"
                  >
                    Cancel Request
                  </button>
                </div>
              </article>
            }
          </div>
        }
      </section>
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .section-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 14px;
    }
    .section-head .title {
      margin: 0;
    }
    .empty-state-box {
      display: grid;
      place-items: center;
      min-height: 96px;
      text-align: center;
      color: var(--muted);
    }
    .empty-state-box p {
      margin: 0;
    }
    .friend-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
    }
    .friend-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding: 18px 12px;
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: var(--surface);
      min-width: 0;
    }
    .friend-avatar-link {
      display: inline-flex;
      margin-bottom: 10px;
      border-radius: 50%;
    }
    .friend-info {
      width: 100%;
      min-width: 0;
      margin-bottom: 12px;
    }
    .friend-info .name {
      font-weight: 700;
      overflow-wrap: anywhere;
    }
    .friend-handle {
      overflow-wrap: anywhere;
    }
    .friend-card-actions {
      display: flex;
      flex-direction: column;
      gap: 8px;
      width: 100%;
      margin-top: auto;
    }
    .friend-card-actions button,
    .friend-card-actions .btn-link {
      width: 100%;
      justify-content: center;
      text-align: center;
    }
    @media (max-width: 700px) {
      .friend-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 9px;
      }
      .friend-card {
        padding: 14px 10px;
      }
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
      error: (err) => {
        if (err?.status === 401) {
          this.errorMessage.set('Your session expired. Sign in again to view friends.');
        } else {
          this.errorMessage.set('Unable to load friends.');
        }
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
        this.errorMessage.set('Failed to remove friend.');
        this.busyUserId.set(null);
      }
    });
  }
}
