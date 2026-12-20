import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { FriendUserResponse, FriendshipStatusResponse } from '../../core/models/friend.models';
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
      <a routerLink="/search" class="accent-link heading-link">Find people →</a>
    </div>

    @if (statusMessage()) {
      <div class="notice status-banner" role="status">{{ statusMessage() }}</div>
    }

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
          <h2 class="title">Incoming requests</h2>
          <span class="pill">{{ incoming().length }} pending</span>
        </div>
        @if (incoming().length === 0) {
          <div class="empty-state-box">
            <p class="small">No incoming friend requests.</p>
          </div>
        } @else {
          <div class="request-list">
            @for (req of incoming(); track req.friendshipId) {
              <article class="person request-row">
                <a class="request-avatar-link" [routerLink]="['/users', req.userId]" [attr.aria-label]="'View ' + (req.displayName || req.username) + ' profile'">
                  <app-avatar [src]="req.avatarUrl" [name]="req.displayName || req.username" size="md" />
                </a>
                <div class="grow request-info">
                  <div class="name">
                    <a [routerLink]="['/users', req.userId]">{{ req.displayName || req.username }}</a>
                  </div>
                  <div class="small friend-handle">@{{ req.username }} · Wants to connect</div>
                </div>
                <div class="person-actions request-actions">
                  <button
                    type="button"
                    class="primary"
                    [attr.aria-label]="'Accept friend request from ' + (req.displayName || req.username)"
                    [disabled]="busyUserId() === req.userId"
                    (click)="accept(req.userId)"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    class="secondary"
                    [attr.aria-label]="'Reject friend request from ' + (req.displayName || req.username)"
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
          <h2 class="title">Your friends</h2>
          <span class="pill">{{ friends().length }} {{ friends().length === 1 ? 'friend' : 'friends' }}</span>
        </div>
        @if (friends().length === 0) {
          <div class="empty-state-box">
            <p class="small">You have not added any friends yet.</p>
            <a routerLink="/search" class="accent-link">Discover people in Search →</a>
          </div>
        } @else {
          <div class="friend-grid">
            @for (friend of friends(); track friend.friendshipId) {
              <article class="friend-card friend-row">
                <a class="friend-avatar-link" [routerLink]="['/users', friend.userId]" [attr.aria-label]="'View ' + (friend.displayName || friend.username) + ' profile'">
                  <app-avatar [src]="friend.avatarUrl" [name]="friend.displayName || friend.username" size="lg" />
                </a>
                <div class="friend-info">
                  <div class="name">
                    <a [routerLink]="['/users', friend.userId]">{{ friend.displayName || friend.username }}</a>
                  </div>
                  <div class="small friend-handle">@{{ friend.username }}</div>
                </div>
                <div class="friend-card-actions">
                  <a
                    class="secondary btn-link"
                    [routerLink]="['/users', friend.userId]"
                    [attr.aria-label]="'View ' + (friend.displayName || friend.username) + ' profile'"
                  >View profile</a>
                  <button
                    type="button"
                    class="ghost unfriend-btn"
                    [attr.aria-label]="'Unfriend ' + (friend.displayName || friend.username)"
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
          <h2 class="title">Sent requests</h2>
          <span class="pill">{{ outgoing().length }} pending</span>
        </div>
        @if (outgoing().length === 0) {
          <div class="empty-state-box">
            <p class="small">No pending sent requests.</p>
          </div>
        } @else {
          <div class="request-list">
            @for (req of outgoing(); track req.friendshipId) {
              <article class="person request-row">
                <a class="request-avatar-link" [routerLink]="['/users', req.userId]" [attr.aria-label]="'View ' + (req.displayName || req.username) + ' profile'">
                  <app-avatar [src]="req.avatarUrl" [name]="req.displayName || req.username" size="md" />
                </a>
                <div class="grow request-info">
                  <div class="name">
                    <a [routerLink]="['/users', req.userId]">{{ req.displayName || req.username }}</a>
                  </div>
                  <div class="small friend-handle">@{{ req.username }} · Pending approval</div>
                </div>
                <div class="person-actions request-actions">
                  <button
                    type="button"
                    class="secondary"
                    [attr.aria-label]="'Cancel friend request to ' + (req.displayName || req.username)"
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
    .heading-link {
      font-size: 13px;
      white-space: nowrap;
    }
    .status-banner {
      margin-bottom: 16px;
    }
    .section-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      margin-bottom: 14px;
      flex-wrap: wrap;
    }
    .section-head .title {
      margin: 0;
    }
    .empty-state-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-height: 92px;
      text-align: center;
      color: var(--muted);
    }
    .empty-state-box p {
      margin: 0;
    }
    .request-list {
      display: flex;
      flex-direction: column;
    }
    .request-row {
      padding: 12px 0;
      margin: 0;
      border-bottom: 1px solid var(--line);
    }
    .request-row:first-child {
      padding-top: 2px;
    }
    .request-row:last-child {
      border-bottom: 0;
      padding-bottom: 2px;
    }
    .request-avatar-link {
      display: inline-flex;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .request-info {
      min-width: 0;
    }
    .request-info .name a:hover,
    .friend-info .name a:hover {
      color: var(--brand-text);
      text-decoration: underline;
    }
    .request-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
      flex-wrap: wrap;
    }
    .friend-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
    }
    .friend-card {
      --avatar-lg-size: 70px;
      --avatar-lg-font-size: 23px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding: 19px 12px;
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: var(--surface);
      box-shadow: var(--shadow);
      min-width: 0;
      overflow: hidden;
    }
    .friend-avatar-link {
      display: inline-flex;
      margin-bottom: 11px;
      border-radius: 50%;
    }
    .friend-info {
      width: 100%;
      min-width: 0;
      margin-bottom: 12px;
    }
    .friend-info .name {
      font-weight: 780;
      overflow-wrap: anywhere;
    }
    .friend-handle {
      overflow-wrap: anywhere;
      margin-top: 2px;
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
      max-width: 100%;
      min-height: 40px;
      padding: 8px 10px;
      font-size: 13px;
      line-height: 1.25;
      white-space: normal;
      overflow-wrap: anywhere;
      justify-content: center;
      text-align: center;
    }
    .unfriend-btn:hover:not(:disabled) {
      background: var(--err-bg);
      color: var(--err-text);
    }
    @media (max-width: 900px) {
      .friend-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
      }
    }
    @media (max-width: 767px) {
      .request-row {
        flex-wrap: wrap;
        gap: 10px;
      }
      .request-actions {
        width: 100%;
        margin-left: 0;
      }
      .request-actions button {
        flex: 1 1 0;
        min-width: 100px;
        white-space: normal;
        line-height: 1.25;
      }
      .friend-grid {
        gap: 9px;
      }
      .friend-card {
        --avatar-lg-size: 56px;
        --avatar-lg-font-size: 18px;
        padding: 15px 10px;
      }
      .friend-card-actions button,
      .friend-card-actions .btn-link {
        padding: 8px 8px;
        font-size: 12.5px;
      }
    }
    @media (max-width: 330px) {
      .friend-grid {
        grid-template-columns: minmax(0, 1fr);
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
  readonly statusMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(clearStatus = true): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    if (clearStatus) {
      this.statusMessage.set(null);
    }

    this.friendService.getFriends().subscribe({
      next: (res) => {
        this.friends.set(res.friends);
        this.loadRequests();
      },
      error: (err) => {
        this.errorMessage.set(this.formatLoadError(err, 'Unable to load friends.'));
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
      error: (err) => {
        this.errorMessage.set(this.formatLoadError(err, 'Unable to load pending friend requests.'));
        this.loading.set(false);
      }
    });
  }

  accept(userId: string): void {
    this.runRequestAction(
      userId,
      () => this.friendService.acceptRequest(userId),
      'Friend request accepted.',
      'Failed to accept friend request.'
    );
  }

  reject(userId: string): void {
    this.runRequestAction(
      userId,
      () => this.friendService.rejectRequest(userId),
      'Friend request rejected.',
      'Failed to reject friend request.'
    );
  }

  cancel(userId: string): void {
    this.runRequestAction(
      userId,
      () => this.friendService.cancelRequest(userId),
      'Friend request cancelled.',
      'Failed to cancel friend request.'
    );
  }

  unfriend(userId: string): void {
    this.runRequestAction(
      userId,
      () => this.friendService.unfriend(userId),
      'Friend removed.',
      'Failed to remove friend.'
    );
  }

  private runRequestAction(
    userId: string,
    invoke: () => Observable<FriendshipStatusResponse>,
    successMessage: string,
    fallbackError: string
  ): void {
    if (!userId || this.busyUserId() === userId) {
      return;
    }

    this.busyUserId.set(userId);
    this.errorMessage.set(null);
    this.statusMessage.set(null);

    invoke().subscribe({
      next: () => {
        this.busyUserId.set(null);
        this.statusMessage.set(successMessage);
        this.loadAll(false);
      },
      error: (err) => {
        this.errorMessage.set(this.formatActionError(err, fallbackError));
        this.busyUserId.set(null);
      }
    });
  }

  private formatLoadError(err: { status?: number; error?: { message?: string } } | null | undefined, fallback: string): string {
    if (err?.status === 401) {
      return 'Your session expired. Sign in again to view friends.';
    }
    if (err?.status === 403) {
      return 'You do not have permission to view these friends.';
    }
    return err?.error?.message ?? fallback;
  }

  private formatActionError(err: { status?: number; error?: { message?: string } } | null | undefined, fallback: string): string {
    if (err?.status === 401) {
      return 'Your session expired. Sign in again to continue.';
    }
    if (err?.status === 403) {
      return err.error?.message ?? 'You do not have permission to perform this action.';
    }
    if (err?.status === 404) {
      return err.error?.message ?? 'This friend request is no longer available.';
    }
    return err?.error?.message ?? fallback;
  }
}
