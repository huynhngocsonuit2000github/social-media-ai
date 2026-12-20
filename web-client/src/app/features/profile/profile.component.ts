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

type ProfileTab = 'posts' | 'about';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule, AvatarComponent, SkeletonComponent, EmptyStateComponent],
  template: `
    @if (loadingProfile()) {
      <app-skeleton variant="card" [count]="1" />
    } @else if (profileError()) {
      <div class="error-banner" role="alert">
        <span>{{ profileError() }}</span>
      </div>
    } @else if (profileUser(); as user) {
      <section class="card">
        <div
          class="cover cover-banner"
          [class.has-cover]="!!getSafeCoverBackground(user.coverUrl)"
          [style.backgroundImage]="getSafeCoverBackground(user.coverUrl)"
        ></div>

        <div class="identity">
          <app-avatar
            [src]="user.avatarUrl"
            [name]="user.displayName || user.username"
            size="xl"
          />

          <div class="row spread identity-header" style="align-items: flex-start; flex-wrap: wrap">
            <div class="grow">
              <h1>{{ user.displayName || user.username }}</h1>
              <div class="small">@{{ user.username }}</div>
            </div>

            @if (isOwnProfile()) {
              <button type="button" class="secondary" (click)="editing.set(!editing())">
                {{ editing() ? 'Close editor' : 'Edit profile' }}
              </button>
            } @else if (authService.isAuthenticated()) {
              @if (friendshipStatus() === 'None') {
                <button
                  type="button"
                  class="primary friend-btn-primary"
                  [disabled]="friendBusy()"
                  (click)="sendFriendRequest(user.id)"
                >
                  Add Friend
                </button>
              } @else if (friendshipStatus() === 'PendingOutgoing') {
                <button
                  type="button"
                  class="secondary"
                  [disabled]="friendBusy()"
                  (click)="cancelFriendRequest(user.id)"
                >
                  Cancel Request
                </button>
              } @else if (friendshipStatus() === 'PendingIncoming') {
                <div class="row">
                  <button
                    type="button"
                    class="primary"
                    [disabled]="friendBusy()"
                    (click)="acceptFriendRequest(user.id)"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    class="secondary"
                    [disabled]="friendBusy()"
                    (click)="rejectFriendRequest(user.id)"
                  >
                    Reject
                  </button>
                </div>
              } @else if (friendshipStatus() === 'Accepted') {
                <button
                  type="button"
                  class="secondary"
                  [disabled]="friendBusy()"
                  (click)="unfriendUser(user.id)"
                >
                  Unfriend
                </button>
              }
            }
          </div>

          <p style="margin: 15px 0">{{ user.bio || 'No bio added yet.' }}</p>
        </div>
      </section>

      @if (statusMessage()) {
        <div class="notice status-banner" role="status" style="margin-bottom: 16px">{{ statusMessage() }}</div>
      }
      @if (errorMessage()) {
        <div class="error-banner" role="alert">{{ errorMessage() }}</div>
      }

      @if (isOwnProfile() && editing()) {
        <section class="card">
          <h2 class="title">Edit profile details</h2>
          <form class="edit-form" (ngSubmit)="saveProfile()">
            <label class="field">
              <span class="small">Display name</span>
              <input class="query" type="text" name="displayName" [(ngModel)]="displayName" required />
            </label>
            <label class="field">
              <span class="small">Avatar URL</span>
              <input class="query" type="url" name="avatarUrl" [(ngModel)]="avatarUrl" />
            </label>
            <label class="field">
              <span class="small">Cover image URL</span>
              <input class="query" type="url" name="coverUrl" [(ngModel)]="coverUrl" />
            </label>
            <label class="field">
              <span class="small">Bio</span>
              <textarea class="query" name="bio" [(ngModel)]="bio" rows="3" maxlength="500"></textarea>
            </label>
            <div class="row spread">
              <button type="button" class="secondary" (click)="logout()">Log Out</button>
              <button type="submit" class="primary" [disabled]="saving()">
                {{ saving() ? 'Saving...' : 'Save profile' }}
              </button>
            </div>
          </form>
        </section>
      }

      <div class="tabs" role="tablist" aria-label="Profile sections">
        <button
          id="profile-tab-posts"
          type="button"
          role="tab"
          class="chip"
          [class.active]="activeTab() === 'posts'"
          [attr.aria-selected]="activeTab() === 'posts'"
          (click)="activeTab.set('posts')"
        >
          Posts
        </button>
        <button
          id="profile-tab-about"
          type="button"
          role="tab"
          class="chip"
          [class.active]="activeTab() === 'about'"
          [attr.aria-selected]="activeTab() === 'about'"
          (click)="activeTab.set('about')"
        >
          About
        </button>
      </div>

      @if (activeTab() === 'posts') {
        @if (loadingTimeline()) {
          <app-skeleton variant="post" [count]="2" />
        } @else if (timelinePosts().length === 0) {
          <app-empty-state
            title="No posts on this timeline"
            message="Shared posts visible to you will appear here."
          />
        } @else {
          @for (post of timelinePosts(); track post.id) {
            <article class="card post timeline-post">
              <div class="row">
                <app-avatar [name]="post.authorDisplayName || post.authorUsername" size="md" />
                <div class="grow">
                  <div class="name">{{ post.authorDisplayName || post.authorUsername }}</div>
                  <div class="small">
                    {{ post.createdAtUtc | date: 'mediumDate' }} ·
                    <span class="audience-badge">{{ formatAudience(post.audience) }}</span>
                  </div>
                </div>
              </div>
              <p class="post-content">{{ post.content }}</p>
              <div class="stats">
                <span>♡ {{ post.likeCount }} {{ post.likeCount === 1 ? 'like' : 'likes' }}</span>
                <span>{{ post.commentCount }} {{ post.commentCount === 1 ? 'comment' : 'comments' }}</span>
              </div>
              @if (authService.isAuthenticated()) {
                <div class="actions">
                  <button
                    type="button"
                    [class.liked]="post.isLikedByCurrentUser"
                    (click)="toggleTimelineLike(post)"
                  >
                    <span aria-hidden="true">♡</span>
                    Like
                  </button>
                  <button type="button" (click)="openPostInFeed(post.id)">
                    <span aria-hidden="true">▤</span>
                    Comment
                  </button>
                </div>
              }
            </article>
          }
        }
      } @else {
        <section class="card">
          <h2 class="title">About</h2>
          <p style="margin: 0 0 8px">{{ user.bio || 'No bio added yet.' }}</p>
          <div class="small">Username: @{{ user.username }}</div>
          <div class="small">Joined: {{ user.createdAtUtc | date: 'mediumDate' }}</div>
        </section>
      }
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; }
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

  readonly activeTab = signal<ProfileTab>('posts');
  readonly editing = signal(false);
  readonly profileUser = signal<UserProfile | null>(null);
  readonly timelinePosts = signal<PostResponse[]>([]);
  readonly loadingProfile = signal(true);
  readonly loadingTimeline = signal(true);
  readonly profileError = signal<string | null>(null);
  readonly statusMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly saving = signal(false);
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
        return 'Only me';
      default:
        return 'Public';
    }
  }

  ngOnInit(): void {
    this.route.queryParamMap?.subscribe((qp) => {
      if (qp.get('edit') === '1') {
        this.editing.set(true);
      }
    });

    this.route.paramMap.subscribe((params) => {
      const routeUserId = params.get('id');
      this.statusMessage.set(null);
      this.errorMessage.set(null);
      this.profileError.set(null);

      if (routeUserId && routeUserId !== this.authService.currentUser()?.id) {
        this.editing.set(false);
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

  toggleTimelineLike(post: PostResponse): void {
    const request$ = post.isLikedByCurrentUser
      ? this.postService.unlikePost?.(post.id)
      : this.postService.likePost?.(post.id);
    if (!request$) {
      return;
    }
    request$.subscribe({
      next: (res) => {
        this.timelinePosts.update((posts) =>
          posts.map((p) =>
            p.id === post.id
              ? { ...p, likeCount: res.likeCount, isLikedByCurrentUser: res.isLikedByCurrentUser }
              : p
          )
        );
      }
    });
  }

  openPostInFeed(postId: string): void {
    void this.router.navigate(['/feed'], { fragment: `post-${postId}` });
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
          this.editing.set(false);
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
