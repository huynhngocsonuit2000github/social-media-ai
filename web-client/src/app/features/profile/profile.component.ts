import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { UserProfile } from '../../core/models/auth.models';
import { FriendshipStatus } from '../../core/models/friend.models';
import { PostAudience, PostResponse } from '../../core/models/post.models';
import { AuthService } from '../../core/services/auth.service';
import { FriendService } from '../../core/services/friend.service';
import { PostService } from '../../core/services/post.service';
import { AvatarComponent } from '../../shared/components/avatar/avatar.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule, AvatarComponent, SkeletonComponent, EmptyStateComponent],
  template: `
    <section class="social-page profile-page">
      @if (loadingProfile()) {
        <app-skeleton variant="card" [count]="1" />
      } @else if (profileError()) {
        <div class="social-card error-card">
          <p class="social-banner social-banner-error" role="alert">{{ profileError() }}</p>
        </div>
      } @else if (profileUser(); as user) {
        <article class="social-card profile-card">
          <div
            class="cover-banner"
            [class.has-cover]="!!getSafeCoverBackground(user.coverUrl)"
            [style.backgroundImage]="getSafeCoverBackground(user.coverUrl)"
          ></div>

          <div class="profile-body">
            <div class="profile-header">
              <div class="identity-summary">
                <div class="profile-avatar-wrap">
                  <app-avatar
                    [src]="user.avatarUrl"
                    [name]="user.displayName || user.username"
                    size="xl"
                  />
                </div>
                <div class="identity-text">
                  <h1>{{ user.displayName }}</h1>
                  <p class="username">&#64;{{ user.username }}</p>
                  @if (isOwnProfile()) {
                    <p class="email">{{ user.email }}</p>
                  }
                </div>
              </div>

              @if (isOwnProfile()) {
                <button type="button" class="social-btn social-btn-secondary social-btn-sm logout-btn" (click)="logout()">
                  Log Out
                </button>
              } @else if (authService.isAuthenticated()) {
                <div class="friend-actions">
                  @switch (friendshipStatus()) {
                    @case ('None') {
                      <button
                        type="button"
                        class="social-btn social-btn-primary social-btn-sm friend-btn-primary"
                        [disabled]="friendBusy()"
                        (click)="sendFriendRequest(user.id)"
                      >
                        Add Friend
                      </button>
                    }
                    @case ('PendingOutgoing') {
                      <span class="social-badge">Request Sent</span>
                      <button
                        type="button"
                        class="social-btn social-btn-secondary social-btn-sm"
                        [disabled]="friendBusy()"
                        (click)="cancelFriendRequest(user.id)"
                      >
                        Cancel Request
                      </button>
                    }
                    @case ('PendingIncoming') {
                      <button
                        type="button"
                        class="social-btn social-btn-primary social-btn-sm friend-btn-primary"
                        [disabled]="friendBusy()"
                        (click)="acceptFriendRequest(user.id)"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        class="social-btn social-btn-secondary social-btn-sm"
                        [disabled]="friendBusy()"
                        (click)="rejectFriendRequest(user.id)"
                      >
                        Reject
                      </button>
                    }
                    @case ('Accepted') {
                      <span class="social-badge social-badge-accent">Friends</span>
                      <button
                        type="button"
                        class="social-btn social-btn-danger social-btn-sm"
                        [disabled]="friendBusy()"
                        (click)="unfriendUser(user.id)"
                      >
                        Unfriend
                      </button>
                    }
                  }
                </div>
              }
            </div>

            <div class="profile-about">
              @if (user.bio) {
                <p class="profile-bio">{{ user.bio }}</p>
              } @else {
                <p class="profile-bio muted-text">No bio added yet.</p>
              }
            </div>
          </div>
        </article>

        @if (isOwnProfile()) {
          <section class="social-card edit-card" aria-label="Edit profile">
            @if (statusMessage()) {
              <p class="social-banner social-banner-success status-banner">{{ statusMessage() }}</p>
            }
            @if (errorMessage()) {
              <p class="social-banner social-banner-error error-banner" role="alert">{{ errorMessage() }}</p>
            }

            <form class="edit-form" (ngSubmit)="saveProfile()">
              <h2>Edit Profile</h2>

              <div class="form-grid">
                <label class="form-field">
                  <span>Display Name</span>
                  <input
                    class="social-input"
                    type="text"
                    name="displayName"
                    [(ngModel)]="displayName"
                    required
                    maxlength="100"
                  />
                </label>

                <label class="form-field">
                  <span>Avatar URL</span>
                  <input
                    class="social-input"
                    type="url"
                    name="avatarUrl"
                    [(ngModel)]="avatarUrl"
                    maxlength="500"
                    placeholder="https://..."
                  />
                </label>

                <label class="form-field full-span">
                  <span>Cover URL</span>
                  <input
                    class="social-input"
                    type="url"
                    name="coverUrl"
                    [(ngModel)]="coverUrl"
                    maxlength="500"
                    placeholder="https://..."
                  />
                </label>

                <label class="form-field full-span">
                  <span>Bio</span>
                  <textarea
                    class="social-textarea"
                    name="bio"
                    [(ngModel)]="bio"
                    rows="3"
                    maxlength="500"
                    placeholder="Tell people about yourself..."
                  ></textarea>
                </label>
              </div>

              <div class="edit-form-footer">
                <button type="submit" class="social-btn social-btn-primary" [disabled]="saving()">
                  {{ saving() ? 'Saving...' : 'Save Profile' }}
                </button>
              </div>
            </form>
          </section>
        }

        <section class="timeline-section" aria-label="User timeline">
          <div class="timeline-header">
            <h2>Timeline</h2>
            <span class="social-badge">{{ timelinePosts().length }} {{ timelinePosts().length === 1 ? 'post' : 'posts' }}</span>
          </div>

          @if (loadingTimeline()) {
            <app-skeleton variant="post" [count]="2" />
          } @else if (timelinePosts().length === 0) {
            <app-empty-state
              title="No posts yet"
              message="Posts published on this profile timeline will appear here."
            />
          } @else {
            <div class="timeline-list">
              @for (post of timelinePosts(); track post.id) {
                <article class="social-card timeline-post">
                  <header class="post-card-header">
                    <div class="post-author-row">
                      <app-avatar
                        [src]="user.avatarUrl"
                        [name]="post.authorDisplayName || post.authorUsername"
                        size="md"
                      />
                      <div class="post-author-info">
                        <div class="post-author-name">
                          <strong>{{ post.authorDisplayName }}</strong>
                          <span class="post-handle">&#64;{{ post.authorUsername }}</span>
                        </div>
                        <div class="post-meta-line">
                          <time [attr.datetime]="post.createdAtUtc">
                            {{ post.createdAtUtc | date: 'medium' }}
                          </time>
                          @if (post.isEdited) {
                            <span class="edited-badge">&middot; (edited)</span>
                          }
                          @if (post.audience) {
                            <span class="social-badge">{{ formatAudience(post.audience) }}</span>
                          }
                        </div>
                      </div>
                    </div>
                  </header>

                  <p class="post-body-text post-content">{{ post.content }}</p>

                  <div class="post-stats-row">
                    <span>{{ post.likeCount }} {{ post.likeCount === 1 ? 'like' : 'likes' }}</span>
                    <span>{{ post.commentCount }} {{ post.commentCount === 1 ? 'comment' : 'comments' }}</span>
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
    .profile-card { overflow: hidden; }
    .error-card, .edit-card { padding: 1.1rem 1.2rem; }
    .cover-banner { height: 170px; background: var(--cover-gradient); background-size: cover; background-position: center; }
    .profile-body { padding: 0 1.2rem 1.2rem; }
    .profile-header { display: flex; justify-content: space-between; align-items: flex-end; gap: 0.9rem; flex-wrap: wrap; padding-bottom: 0.9rem; border-bottom: 1px solid var(--border-subtle); }
    .identity-summary { display: flex; align-items: flex-end; gap: 0.95rem; min-width: 0; flex-wrap: wrap; }
    .profile-avatar-wrap { margin-top: -46px; }
    .identity-text { padding-top: 0.5rem; min-width: 0; }
    .identity-text h1 { margin: 0; font-size: 1.4rem; line-height: 1.25; color: var(--text-primary); overflow-wrap: anywhere; }
    .username, .email { margin: 0.12rem 0 0; font-size: 0.88rem; color: var(--text-muted); overflow-wrap: anywhere; }
    .friend-actions { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; }
    .profile-about { padding-top: 0.9rem; }
    .profile-bio { margin: 0; font-size: 0.95rem; line-height: 1.55; color: var(--text-primary); white-space: pre-wrap; overflow-wrap: anywhere; }
    .muted-text { color: var(--text-muted); }
    .edit-card .social-banner { margin-bottom: 0.9rem; }
    .edit-form h2 { margin: 0 0 0.9rem; font-size: 1.05rem; color: var(--text-primary); }
    .form-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.85rem; }
    .form-field { display: flex; flex-direction: column; gap: 0.3rem; font-size: 0.88rem; font-weight: 600; color: var(--text-secondary); }
    .edit-form-footer { display: flex; justify-content: flex-end; margin-top: 1rem; }
    .timeline-section { display: flex; flex-direction: column; gap: 0.85rem; }
    .timeline-header { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; }
    .timeline-header h2 { margin: 0; font-size: 1.12rem; color: var(--text-primary); }
    .timeline-list { display: flex; flex-direction: column; gap: 0.85rem; }
    .timeline-post { padding: 1rem 1.1rem; transition: border-color 0.15s ease; }
    .timeline-post:hover { border-color: var(--border-strong); }
    .edited-badge { color: var(--text-muted); }
    @media (max-width: 479px) { .cover-banner { height: 128px; } .profile-body, .edit-card { padding-left: 0.9rem; padding-right: 0.9rem; } .timeline-post { padding: 0.9rem; } }
    @media (min-width: 640px) { .form-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .full-span { grid-column: 1 / -1; } }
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

  getSafeCoverBackground(coverUrl: string | null | undefined): string | null {
    const trimmed = coverUrl?.trim();
    if (!trimmed) {
      return null;
    }

    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
      }

      const escaped = parsed.href.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      return `url("${escaped}")`;
    } catch {
      return null;
    }
  }

  formatAudience(audience: PostAudience | undefined): string {
    switch (audience) {
      case 'Friends':
        return 'Friends';
      case 'OnlyMe':
        return 'Only Me';
      default:
        return 'Public';
    }
  }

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
