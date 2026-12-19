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
    <section class="social-page friends-page">
      <header class="social-page-header friends-header">
        <div>
          <h1>Friends</h1>
          <p class="social-subtitle">Manage your connections and pending friend requests.</p>
        </div>
        <button
          type="button"
          class="social-btn social-btn-secondary social-btn-sm refresh-btn"
          (click)="loadAll()"
          [disabled]="loading()"
        >
          {{ loading() ? 'Refreshing...' : 'Refresh' }}
        </button>
      </header>

      @if (errorMessage()) {
        <p class="social-banner social-banner-error" role="alert">{{ errorMessage() }}</p>
      }

      @if (loading()) {
        <app-skeleton variant="notification" [count]="4" />
      } @else {
        <section class="social-card panel" aria-label="Incoming friend requests">
          <div class="panel-header">
            <h2>Incoming Requests</h2>
            <span class="social-badge" [class.social-badge-accent]="incoming().length > 0">
              {{ incoming().length }}
            </span>
          </div>
          @if (incoming().length === 0) {
            <p class="muted-text">No incoming friend requests.</p>
          } @else {
            <ul class="user-list">
              @for (item of incoming(); track item.friendshipId) {
                <li class="user-row">
                  <a class="user-info" [routerLink]="['/users', item.userId]">
                    <app-avatar [src]="item.avatarUrl" [name]="item.displayName" size="md" />
                    <div class="user-text">
                      <span class="display-name">{{ item.displayName }}</span>
                      <span class="username">&#64;{{ item.username }}</span>
                    </div>
                  </a>
                  <div class="row-actions">
                    <button
                      type="button"
                      class="social-btn social-btn-primary social-btn-sm"
                      [disabled]="busyUserId() === item.userId"
                      (click)="accept(item.userId)"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      class="social-btn social-btn-secondary social-btn-sm"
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

        <section class="social-card panel" aria-label="Outgoing friend requests">
          <div class="panel-header">
            <h2>Sent Requests</h2>
            <span class="social-badge">{{ outgoing().length }}</span>
          </div>
          @if (outgoing().length === 0) {
            <p class="muted-text">No pending sent requests.</p>
          } @else {
            <ul class="user-list">
              @for (item of outgoing(); track item.friendshipId) {
                <li class="user-row">
                  <a class="user-info" [routerLink]="['/users', item.userId]">
                    <app-avatar [src]="item.avatarUrl" [name]="item.displayName" size="md" />
                    <div class="user-text">
                      <span class="display-name">{{ item.displayName }}</span>
                      <span class="username">&#64;{{ item.username }}</span>
                    </div>
                  </a>
                  <div class="row-actions">
                    <button
                      type="button"
                      class="social-btn social-btn-secondary social-btn-sm"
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

        <section class="social-card panel" aria-label="Accepted friends">
          <div class="panel-header">
            <h2>Your Friends</h2>
            <span class="social-badge">{{ friends().length }}</span>
          </div>
          @if (friends().length === 0) {
            <p class="muted-text">You have not added any friends yet.</p>
          } @else {
            <ul class="user-list friends-grid">
              @for (friend of friends(); track friend.friendshipId) {
                <li class="user-row">
                  <a class="user-info" [routerLink]="['/users', friend.userId]">
                    <app-avatar [src]="friend.avatarUrl" [name]="friend.displayName" size="md" />
                    <div class="user-text">
                      <span class="display-name">{{ friend.displayName }}</span>
                      <span class="username">&#64;{{ friend.username }}</span>
                    </div>
                  </a>
                  <div class="row-actions">
                    <button
                      type="button"
                      class="social-btn social-btn-danger social-btn-sm"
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
    .panel { padding: 1rem 1.2rem; }
    .panel-header { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; margin-bottom: 0.85rem; }
    .panel h2 { margin: 0; font-size: 1.05rem; color: var(--text-primary); }
    .user-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.65rem; }
    .user-row { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; padding: 0.65rem 0.75rem; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); background: var(--bg-page); transition: border-color 0.15s ease, background-color 0.15s ease; }
    .user-row:hover { border-color: var(--border-strong); background: var(--bg-surface); }
    .user-info { display: flex; align-items: center; gap: 0.75rem; min-width: 0; flex: 1 1 170px; }
    .user-info:hover .display-name { text-decoration: underline; }
    .user-text { min-width: 0; }
    .display-name { display: block; font-weight: 700; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .username { display: block; font-size: 0.84rem; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .row-actions { display: flex; gap: 0.45rem; flex-wrap: wrap; }
    .muted-text { color: var(--text-muted); margin: 0; font-size: 0.92rem; }
    @media (max-width: 479px) { .panel { padding: 0.9rem; } }
    @media (min-width: 640px) { .friends-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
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
