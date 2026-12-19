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
        <h2 class="title">Incoming requests · {{ incoming().length }}</h2>
        @if (incoming().length === 0) {
          <p class="small" style="margin: 0">No incoming friend requests.</p>
        } @else {
          @for (req of incoming(); track req.friendshipId) {
            <div class="person">
              <a [routerLink]="['/users', req.userId]">
                <app-avatar [src]="req.avatarUrl" [name]="req.displayName || req.username" size="lg" />
              </a>
              <div class="grow">
                <div class="name">
                  <a [routerLink]="['/users', req.userId]">{{ req.displayName || req.username }}</a>
                </div>
                <div class="small">@{{ req.username }}</div>
              </div>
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
          }
        }
      </section>

      <section class="card" aria-label="Accepted friends">
        <h2 class="title">Your friends · {{ friends().length }}</h2>
        @if (friends().length === 0) {
          <p class="small" style="margin: 0">You have not added any friends yet.</p>
        } @else {
          @for (friend of friends(); track friend.friendshipId) {
            <div class="person friend-row">
              <a [routerLink]="['/users', friend.userId]">
                <app-avatar [src]="friend.avatarUrl" [name]="friend.displayName || friend.username" size="lg" />
              </a>
              <div class="grow">
                <div class="name">
                  <a [routerLink]="['/users', friend.userId]">{{ friend.displayName || friend.username }}</a>
                </div>
                <div class="small">@{{ friend.username }}</div>
              </div>
              <div class="person-actions">
                <a class="secondary" [routerLink]="['/users', friend.userId]">View profile</a>
                <button
                  type="button"
                  class="icon-btn unfriend-icon-btn"
                  aria-label="Unfriend"
                  title="Unfriend"
                  [disabled]="busyUserId() === friend.userId"
                  (click)="unfriend(friend.userId)"
                >
                  <span class="sr-only">Unfriend</span>
                </button>
              </div>
            </div>
          }
        }
      </section>

      <section class="card" aria-label="Outgoing friend requests">
        <h2 class="title">Sent requests</h2>
        @if (outgoing().length === 0) {
          <p class="small">No pending sent requests.</p>
        } @else {
          @for (req of outgoing(); track req.friendshipId) {
            <div class="person">
              <a [routerLink]="['/users', req.userId]">
                <app-avatar [src]="req.avatarUrl" [name]="req.displayName || req.username" size="lg" />
              </a>
              <div class="grow">
                <div class="name">
                  <a [routerLink]="['/users', req.userId]">{{ req.displayName || req.username }}</a>
                </div>
                <div class="small">@{{ req.username }}</div>
              </div>
              <button
                type="button"
                class="secondary"
                [disabled]="busyUserId() === req.userId"
                (click)="cancel(req.userId)"
              >
                Cancel Request
              </button>
            </div>
          }
        }
      </section>
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; }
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
