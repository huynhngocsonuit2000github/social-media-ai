import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { UserProfile } from '../../core/models/auth.models';
import { FriendshipStatus } from '../../core/models/friend.models';
import { PostResponse } from '../../core/models/post.models';
import { AuthService } from '../../core/services/auth.service';
import { FriendService } from '../../core/services/friend.service';
import { PostService } from '../../core/services/post.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="profile-page">
      @if (loadingProfile()) {
        <div class="profile-card">
          <p class="muted-text">Loading profile...</p>
        </div>
      } @else if (profileError()) {
        <div class="profile-card">
          <p class="error-banner" role="alert">{{ profileError() }}</p>
        </div>
      } @else if (profileUser(); as user) {
        <article class="profile-card">
          <div
            class="cover-banner"
            [class.has-cover]="!!user.coverUrl"
            [style.backgroundImage]="user.coverUrl ? 'url(' + user.coverUrl + ')' : null"
          ></div>

          <div class="profile-header">
            <div class="identity-summary">
              @if (user.avatarUrl) {
                <img class="avatar" [src]="user.avatarUrl" [alt]="user.displayName" />
              } @else {
                <div class="avatar avatar-fallback" aria-hidden="true">
                  {{ user.displayName.charAt(0).toUpperCase() }}
                </div>
              }
              <div>
                <h1>{{ user.displayName }}</h1>
                <p class="username">&#64;{{ user.username }}</p>
                @if (isOwnProfile()) {
                  <p class="email">{{ user.email }}</p>
                }
              </div>
            </div>

            @if (isOwnProfile()) {
              <button type="button" class="logout-btn" (click)="logout()">Log Out</button>
            } @else if (authService.isAuthenticated()) {
              <div class="friend-actions">
                @switch (friendshipStatus()) {
                  @case ('None') {
                    <button type="button" class="friend-btn-primary" [disabled]="friendBusy()" (click)="sendFriendRequest(user.id)">
                      Add Friend
                    </button>
                  }
                  @case ('PendingOutgoing') {
                    <button type="button" class="logout-btn" [disabled]="friendBusy()" (click)="cancelFriendRequest(user.id)">
                      Cancel Request
                    </button>
                  }
                  @case ('PendingIncoming') {
                    <button type="button" class="friend-btn-primary" [disabled]="friendBusy()" (click)="acceptFriendRequest(user.id)">
                      Accept
                    </button>
                    <button type="button" class="logout-btn" [disabled]="friendBusy()" (click)="rejectFriendRequest(user.id)">
                      Reject
                    </button>
                  }
                  @case ('Accepted') {
                    <button type="button" class="logout-btn" [disabled]="friendBusy()" (click)="unfriendUser(user.id)">
                      Unfriend
                    </button>
                  }
                }
              </div>
            }
          </div>

          @if (user.bio) {
            <p class="profile-bio">{{ user.bio }}</p>
          } @else {
            <p class="profile-bio muted-text">No bio added yet.</p>
          }

          @if (isOwnProfile()) {
            @if (statusMessage()) {
              <p class="status-banner">{{ statusMessage() }}</p>
            }
            @if (errorMessage()) {
              <p class="error-banner" role="alert">{{ errorMessage() }}</p>
            }

            <form class="edit-form" (ngSubmit)="saveProfile()">
              <h2>Edit Profile</h2>

              <label>
                Display Name
                <input type="text" name="displayName" [(ngModel)]="displayName" required maxlength="100" />
              </label>

              <label>
                Avatar URL
                <input type="url" name="avatarUrl" [(ngModel)]="avatarUrl" maxlength="500" />
              </label>

              <label>
                Cover URL
                <input type="url" name="coverUrl" [(ngModel)]="coverUrl" maxlength="500" />
              </label>

              <label>
                Bio
                <textarea name="bio" [(ngModel)]="bio" rows="3" maxlength="500" placeholder="Tell people about yourself..."></textarea>
              </label>

              <button type="submit" [disabled]="saving()">
                {{ saving() ? 'Saving...' : 'Save Profile' }}
              </button>
            </form>
          }
        </article>

        <section class="timeline-section" aria-label="User timeline">
          <h2>Timeline</h2>

          @if (loadingTimeline()) {
            <p class="muted-text">Loading posts...</p>
          } @else if (timelinePosts().length === 0) {
            <div class="empty-timeline">
              <p class="muted-text">No posts yet.</p>
            </div>
          } @else {
            <div class="timeline-list">
              @for (post of timelinePosts(); track post.id) {
                <article class="timeline-post">
                  <div class="post-meta">
                    <strong>{{ post.authorDisplayName }}</strong>
                    <span class="muted-text">&#64;{{ post.authorUsername }}</span>
                    <span class="muted-text">&middot; {{ post.createdAtUtc | date:'medium' }}</span>
                    @if (post.isEdited) {
                      <span class="edited-badge">(edited)</span>
                    }
                  </div>
                  <p class="post-content">{{ post.content }}</p>
                  <div class="post-stats muted-text">
                    <span>{{ post.likeCount }} likes</span>
                    <span>{{ post.commentCount }} comments</span>
                  </div>
                </article>
              }
            </div>
          }
        </section>
      }
    </section>
  `,
  styles: [`
    .profile-page {
      max-width: 680px;
      margin: 2rem auto;
      padding: 0 1rem;
      display: flex;
      flex-direction: column;
      gap: 1.5rem;
    }
    .profile-card {
      padding: 1.5rem;
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      background: var(--bg-surface);
      box-shadow: var(--shadow-sm);
      overflow: hidden;
    }
    .cover-banner {
      height: 160px;
      margin: -1.5rem -1.5rem 1rem;
      background: linear-gradient(135deg, #0f172a 0%, #334155 100%);
      background-size: cover;
      background-position: center;
    }
    .profile-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 1rem;
      margin-bottom: 1rem;
    }
    .identity-summary {
      display: flex;
      gap: 1rem;
      align-items: center;
    }
    .identity-summary h1 {
      margin: 0 0 0.2rem;
      font-size: 1.35rem;
    }
    .username, .email {
      margin: 0;
      font-size: 0.9rem;
      color: var(--text-secondary, #64748b);
    }
    .avatar {
      width: 68px;
      height: 68px;
      border-radius: 50%;
      object-fit: cover;
      border: 2px solid var(--bg-surface);
    }
    .avatar-fallback {
      display: flex;
      align-items: center;
      justify-content: center;
      background: #0f172a;
      color: #fff;
      font-weight: 700;
      font-size: 1.4rem;
    }
    .profile-bio {
      margin: 0 0 1.25rem;
      line-height: 1.5;
      white-space: pre-wrap;
    }
    .edit-form {
      border-top: 1px solid var(--border-color);
      padding-top: 1.25rem;
    }
    .edit-form h2 {
      margin: 0 0 1rem;
      font-size: 1.05rem;
    }
    label {
      display: block;
      margin-bottom: 1rem;
      font-weight: 500;
    }
    input, textarea {
      display: block;
      width: 100%;
      margin-top: 0.25rem;
      padding: 0.5rem 0.65rem;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: var(--bg-page);
      color: var(--text-primary);
      box-sizing: border-box;
      font-family: inherit;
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
    .timeline-section h2 {
      margin: 0 0 0.75rem;
      font-size: 1.15rem;
    }
    .timeline-list {
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
    }
    .timeline-post, .empty-timeline {
      padding: 1rem;
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      background: var(--bg-surface);
    }
    .post-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
      align-items: baseline;
      margin-bottom: 0.5rem;
      font-size: 0.9rem;
    }
    .post-content {
      margin: 0 0 0.65rem;
      white-space: pre-wrap;
      line-height: 1.5;
    }
    .post-stats {
      display: flex;
      gap: 1rem;
      font-size: 0.85rem;
    }
    .muted-text {
      color: var(--text-secondary, #64748b);
    }
    .edited-badge {
      font-size: 0.8rem;
      color: var(--text-secondary, #64748b);
    }
  `]
})
export class ProfileComponent implements OnInit {
  readonly authService = inject(AuthService);
  private readonly friendService = inject(FriendService);
  private readonly postService = inject(PostService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  displayName = '';
  avatarUrl = '';
  coverUrl = '';
  bio = '';

  readonly profileUser = signal<UserProfile | null>(null);
  readonly loadingProfile = signal(true);
  readonly profileError = signal<string | null>(null);
  readonly timelinePosts = signal<PostResponse[]>([]);
  readonly loadingTimeline = signal(false);

  readonly saving = signal(false);
  readonly statusMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly friendshipStatus = signal<FriendshipStatus>('None');
  readonly friendBusy = signal(false);

  readonly isOwnProfile = computed(() => {
    const profile = this.profileUser();
    const current = this.authService.currentUser();
    return !!profile && !!current && profile.id === current.id;
  });

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const routeUserId = params.get('id');
      this.statusMessage.set(null);
      this.errorMessage.set(null);
      this.profileError.set(null);

      if (routeUserId && routeUserId !== this.authService.currentUser()?.id) {
        if (this.authService.isAuthenticated()) {
          this.friendService.getStatus(routeUserId).subscribe({
            next: (res) => this.friendshipStatus.set(res.status),
            error: () => this.friendshipStatus.set('None')
          });
        }
        this.loadOtherUserProfile(routeUserId);
      } else {
        this.loadOwnProfile();
      }
    });
  }

  private loadOwnProfile(): void {
    const current = this.authService.currentUser();
    if (current) {
      this.applyProfile(current);
      this.loadingProfile.set(false);
      this.loadTimeline(current.id);
    } else {
      this.loadingProfile.set(true);
    }

    this.authService.loadMe().subscribe({
      next: (user) => {
        this.applyProfile(user);
        this.loadingProfile.set(false);
        this.loadTimeline(user.id);
      },
      error: () => {
        this.loadingProfile.set(false);
        this.authService.logout();
        void this.router.navigate(['/login']);
      }
    });
  }

  private loadOtherUserProfile(userId: string): void {
    this.loadingProfile.set(true);
    this.authService.getUserProfile(userId).subscribe({
      next: (user) => {
        this.applyProfile(user);
        this.loadingProfile.set(false);
        this.loadTimeline(user.id);
      },
      error: () => {
        this.profileUser.set(null);
        this.loadingProfile.set(false);
        this.profileError.set('User profile could not be found.');
      }
    });
  }

  private loadTimeline(userId: string): void {
    this.loadingTimeline.set(true);
    this.postService.getFeed(50, 0, userId).subscribe({
      next: (feed) => {
        this.timelinePosts.set(feed.posts);
        this.loadingTimeline.set(false);
      },
      error: () => {
        this.timelinePosts.set([]);
        this.loadingTimeline.set(false);
      }
    });
  }

  private applyProfile(user: UserProfile): void {
    this.profileUser.set(user);
    this.displayName = user.displayName;
    this.avatarUrl = user.avatarUrl ?? '';
    this.coverUrl = user.coverUrl ?? '';
    this.bio = user.bio ?? '';
  }

  saveProfile(): void {
    this.statusMessage.set(null);
    this.errorMessage.set(null);
    this.saving.set(true);

    this.authService
      .updateProfile({
        displayName: this.displayName,
        avatarUrl: this.avatarUrl || null,
        coverUrl: this.coverUrl || null,
        bio: this.bio || null
      })
      .subscribe({
        next: (updated) => {
          this.applyProfile(updated);
          this.saving.set(false);
          this.statusMessage.set('Profile updated.');
        },
        error: (err) => {
          this.saving.set(false);
          this.errorMessage.set(err?.error?.message ?? 'Failed to update profile.');
        }
      });
  }

  sendFriendRequest(targetUserId: string): void {
    this.friendBusy.set(true);
    this.friendService.sendRequest(targetUserId).subscribe({
      next: (res) => {
        this.friendshipStatus.set(res.status);
        this.friendBusy.set(false);
      },
      error: () => this.friendBusy.set(false)
    });
  }

  acceptFriendRequest(targetUserId: string): void {
    this.friendBusy.set(true);
    this.friendService.acceptRequest(targetUserId).subscribe({
      next: (res) => {
        this.friendshipStatus.set(res.status);
        this.friendBusy.set(false);
      },
      error: () => this.friendBusy.set(false)
    });
  }

  rejectFriendRequest(targetUserId: string): void {
    this.friendBusy.set(true);
    this.friendService.rejectRequest(targetUserId).subscribe({
      next: (res) => {
        this.friendshipStatus.set(res.status);
        this.friendBusy.set(false);
      },
      error: () => this.friendBusy.set(false)
    });
  }

  cancelFriendRequest(targetUserId: string): void {
    this.friendBusy.set(true);
    this.friendService.cancelRequest(targetUserId).subscribe({
      next: (res) => {
        this.friendshipStatus.set(res.status);
        this.friendBusy.set(false);
      },
      error: () => this.friendBusy.set(false)
    });
  }

  unfriendUser(targetUserId: string): void {
    this.friendBusy.set(true);
    this.friendService.unfriend(targetUserId).subscribe({
      next: (res) => {
        this.friendshipStatus.set(res.status);
        this.friendBusy.set(false);
      },
      error: () => this.friendBusy.set(false)
    });
  }

  logout(): void {
    this.authService.logout();
    void this.router.navigate(['/login']);
  }
}
