import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable } from 'rxjs';
import { UserProfile } from '../../core/models/auth.models';
import { FriendshipStatus, FriendshipStatusResponse } from '../../core/models/friend.models';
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
        <button type="button" class="secondary" (click)="retryLoad()">Retry</button>
      </div>
    } @else if (profileUser(); as user) {
      <section class="card profile-card">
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

          <div class="row spread identity-header">
            <div class="grow">
              <h1>{{ user.displayName || user.username }}</h1>
              <div class="small">@{{ user.username }}</div>
            </div>

            @if (isOwnProfile()) {
              <button
                type="button"
                class="secondary"
                [attr.aria-expanded]="editing()"
                (click)="toggleEditor()"
              >
                {{ editing() ? 'Close editor' : 'Edit profile' }}
              </button>
            } @else if (authService.isAuthenticated()) {
              <div class="profile-friend-actions">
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
                } @else if (friendshipStatus() === 'Accepted') {
                  <button
                    type="button"
                    class="ghost unfriend-btn"
                    [disabled]="friendBusy()"
                    (click)="unfriendUser(user.id)"
                  >
                    Unfriend
                  </button>
                }
              </div>
            }
          </div>

          <p class="profile-bio">{{ user.bio || 'No bio added yet.' }}</p>
        </div>

        <div class="profile-tabs" role="tablist" aria-label="Profile sections">
          <button
            id="profile-tab-posts"
            type="button"
            role="tab"
            class="profile-tab-btn"
            [class.active]="activeTab() === 'posts'"
            [attr.aria-selected]="activeTab() === 'posts'"
            aria-controls="profile-panel-posts"
            (click)="activeTab.set('posts')"
          >
            Posts
          </button>
          <button
            id="profile-tab-about"
            type="button"
            role="tab"
            class="profile-tab-btn"
            [class.active]="activeTab() === 'about'"
            [attr.aria-selected]="activeTab() === 'about'"
            aria-controls="profile-panel-about"
            (click)="activeTab.set('about')"
          >
            About
          </button>
        </div>
      </section>

      @if (statusMessage()) {
        <div class="notice status-banner" role="status">{{ statusMessage() }}</div>
      }
      @if (errorMessage()) {
        <div class="error-banner" role="alert">{{ errorMessage() }}</div>
      }

      @if (isOwnProfile() && editing()) {
        <section class="card edit-card" aria-label="Edit profile">
          <h2 class="title">Edit profile details</h2>
          <form class="edit-form" (ngSubmit)="saveProfile()">
            <label class="field" for="profile-display-name">
              <span class="small field-label">Display name</span>
              <input
                id="profile-display-name"
                class="query"
                type="text"
                name="displayName"
                [(ngModel)]="displayName"
                maxlength="100"
                required
              />
            </label>
            <label class="field" for="profile-avatar-url">
              <span class="small field-label">Avatar URL</span>
              <input
                id="profile-avatar-url"
                class="query"
                type="url"
                name="avatarUrl"
                [(ngModel)]="avatarUrl"
                maxlength="500"
                placeholder="https://..."
              />
            </label>
            <label class="field" for="profile-cover-url">
              <span class="small field-label">Cover image URL</span>
              <input
                id="profile-cover-url"
                class="query"
                type="url"
                name="coverUrl"
                [(ngModel)]="coverUrl"
                maxlength="500"
                placeholder="https://..."
              />
            </label>
            <label class="field" for="profile-bio">
              <span class="row spread field-label-row">
                <span class="small field-label">Bio</span>
                <span class="small">{{ bio.length }} / 500</span>
              </span>
              <textarea
                id="profile-bio"
                class="query"
                name="bio"
                [(ngModel)]="bio"
                rows="3"
                maxlength="500"
              ></textarea>
            </label>
            <div class="row spread edit-actions">
              <div class="row edit-actions-left">
                <button type="button" class="secondary" (click)="logout()">Log Out</button>
                <button type="button" class="ghost" [disabled]="saving()" (click)="cancelEdit()">Cancel</button>
              </div>
              <button type="submit" class="primary" [disabled]="saving()">
                {{ saving() ? 'Saving...' : 'Save profile' }}
              </button>
            </div>
          </form>
        </section>
      }

      @if (activeTab() === 'posts') {
        <div id="profile-panel-posts" role="tabpanel" aria-labelledby="profile-tab-posts" class="profile-body-grid">
          <aside class="card intro-card" aria-label="Profile introduction">
            <h2 class="title">Intro</h2>
            <p class="intro-bio">{{ user.bio || 'No bio added yet.' }}</p>
            <div class="line"></div>
            <div class="intro-meta">
              <div class="small">Handle: @{{ user.username }}</div>
              <div class="small">Joined: {{ user.createdAtUtc | date: 'mediumDate' }}</div>
            </div>
          </aside>

          <div class="timeline-col">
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
                    <app-avatar
                      [src]="post.authorId === user.id ? user.avatarUrl : null"
                      [name]="post.authorDisplayName || post.authorUsername"
                      size="md"
                    />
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
                        [attr.aria-pressed]="post.isLikedByCurrentUser"
                        (click)="toggleTimelineLike(post)"
                      >
                        <span aria-hidden="true">♡</span>
                        {{ post.isLikedByCurrentUser ? 'Liked' : 'Like' }}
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
          </div>
        </div>
      } @else {
        <section id="profile-panel-about" role="tabpanel" aria-labelledby="profile-tab-about" class="card">
          <h2 class="title">About</h2>
          <p class="intro-bio">{{ user.bio || 'No bio added yet.' }}</p>
          <div class="line"></div>
          <div class="intro-meta">
            <div class="small">Username: @{{ user.username }}</div>
            <div class="small">Joined: {{ user.createdAtUtc | date: 'mediumDate' }}</div>
          </div>
        </section>
      }
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .profile-card {
      padding-bottom: 0;
      overflow: hidden;
    }
    .identity-header {
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 12px;
    }
    .profile-friend-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .profile-bio {
      margin: 14px 0 16px;
      overflow-wrap: anywhere;
      line-height: 1.5;
    }
    .profile-tabs {
      display: flex;
      gap: 22px;
      border-top: 1px solid var(--line);
      margin: 0 -19px;
      padding: 0 19px;
      overflow-x: auto;
    }
    .profile-tab-btn {
      padding: 13px 2px;
      min-height: 44px;
      font-weight: 750;
      color: var(--muted);
      border-bottom: 3px solid transparent;
      white-space: nowrap;
      transition: color 0.15s ease, border-color 0.15s ease;
    }
    .profile-tab-btn:hover {
      color: var(--ink);
    }
    .profile-tab-btn.active {
      color: var(--brand-text);
      border-bottom-color: var(--brand);
    }
    .status-banner {
      margin-bottom: 16px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-bottom: 12px;
    }
    .field-label {
      font-weight: 700;
      color: var(--ink);
    }
    .field-label-row {
      gap: 8px;
    }
    .edit-actions {
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 4px;
    }
    .edit-actions-left {
      flex-wrap: wrap;
      gap: 8px;
    }
    .profile-body-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.45fr);
      gap: 16px;
      align-items: start;
    }
    .intro-card {
      min-width: 0;
    }
    .intro-bio {
      margin: 0;
      overflow-wrap: anywhere;
      line-height: 1.5;
    }
    .intro-meta {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .timeline-col {
      min-width: 0;
    }
    .unfriend-btn:hover:not(:disabled) {
      background: var(--err-bg);
      color: var(--err-text);
    }
    @media (max-width: 900px) {
      .profile-body-grid {
        grid-template-columns: minmax(0, 1fr);
        gap: 0;
      }
    }
    @media (max-width: 767px) {
      .profile-tabs {
        margin: 0 -15px;
        padding: 0 15px;
        gap: 18px;
      }
      .profile-friend-actions {
        width: 100%;
      }
      .profile-friend-actions button {
        flex: 1 1 0;
        min-width: 100px;
      }
      .edit-actions {
        flex-direction: column-reverse;
        align-items: stretch;
      }
      .edit-actions-left {
        justify-content: space-between;
      }
      .edit-actions-left button {
        flex: 1 1 0;
      }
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

  private currentRouteUserId: string | null = null;
  private editQueryRequested = false;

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
      this.editQueryRequested = qp.get('edit') === '1';
      if (this.editQueryRequested && this.isOwnProfile()) {
        this.editing.set(true);
      }
    });

    this.route.paramMap.subscribe((params) => {
      const routeUserId = params.get('id');
      this.currentRouteUserId = routeUserId;
      this.statusMessage.set(null);
      this.errorMessage.set(null);
      this.profileError.set(null);
      this.friendshipStatus.set('None');
      this.friendBusy.set(false);
      this.loadProfileForRoute(routeUserId);
    });
  }

  retryLoad(): void {
    this.profileError.set(null);
    this.loadProfileForRoute(this.currentRouteUserId);
  }

  toggleEditor(): void {
    this.errorMessage.set(null);
    if (this.editing()) {
      this.cancelEdit();
    } else {
      const current = this.profileUser();
      if (current) {
        this.resetFormFields(current);
      }
      this.editing.set(true);
    }
  }

  cancelEdit(): void {
    const current = this.profileUser();
    if (current) {
      this.resetFormFields(current);
    }
    this.errorMessage.set(null);
    this.editing.set(false);
  }

  private loadProfileForRoute(routeUserId: string | null): void {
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
  }

  private loadOwnProfile(): void {
    const current = this.authService.currentUser();
    if (current) {
      this.applyProfile(current);
      this.loadingProfile.set(false);
      if (this.editQueryRequested) {
        this.editing.set(true);
      }
      this.loadTimeline(current.id);
    } else {
      this.loadingProfile.set(true);
    }

    this.authService.loadMe().subscribe({
      next: (user) => {
        this.applyProfile(user);
        this.loadingProfile.set(false);
        if (this.editQueryRequested) {
          this.editing.set(true);
        }
        if (!current || current.id !== user.id) {
          this.loadTimeline(user.id);
        }
      },
      error: (err) => {
        this.loadingProfile.set(false);
        if (err?.status === 401 || err?.status === 403) {
          this.authService.logout();
          void this.router.navigate(['/login']);
          return;
        }
        if (!current) {
          this.profileError.set('Unable to load your profile. Please try again.');
        }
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
      error: (err) => {
        this.profileUser.set(null);
        this.loadingProfile.set(false);
        this.profileError.set(
          err?.status === 404
            ? 'User profile could not be found.'
            : 'Unable to load user profile. Please try again.'
        );
      }
    });
  }

  toggleTimelineLike(post: PostResponse): void {
    if (!this.authService.isAuthenticated()) {
      return;
    }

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
      },
      error: () => {
        this.errorMessage.set('Failed to update like status.');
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
    this.resetFormFields(user);
  }

  private resetFormFields(user: UserProfile): void {
    this.displayName = user.displayName;
    this.avatarUrl = user.avatarUrl ?? '';
    this.coverUrl = user.coverUrl ?? '';
    this.bio = user.bio ?? '';
  }

  saveProfile(): void {
    this.statusMessage.set(null);
    this.errorMessage.set(null);

    const trimmedName = this.displayName.trim();
    if (!trimmedName) {
      this.errorMessage.set('Display name is required.');
      return;
    }

    const trimmedAvatar = this.avatarUrl.trim();
    if (trimmedAvatar && !this.isHttpUrl(trimmedAvatar)) {
      this.errorMessage.set('Avatar URL must start with http:// or https://.');
      return;
    }

    const trimmedCover = this.coverUrl.trim();
    if (trimmedCover && !this.isHttpUrl(trimmedCover)) {
      this.errorMessage.set('Cover image URL must start with http:// or https://.');
      return;
    }

    this.saving.set(true);

    this.authService
      .updateProfile({
        displayName: trimmedName,
        avatarUrl: trimmedAvatar || null,
        coverUrl: trimmedCover || null,
        bio: this.bio.trim() || null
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
    this.runFriendAction(
      () => this.friendService.sendRequest(targetUserId),
      'Friend request sent.',
      'Failed to send friend request.'
    );
  }

  acceptFriendRequest(targetUserId: string): void {
    this.runFriendAction(
      () => this.friendService.acceptRequest(targetUserId),
      'Friend request accepted.',
      'Failed to accept friend request.'
    );
  }

  rejectFriendRequest(targetUserId: string): void {
    this.runFriendAction(
      () => this.friendService.rejectRequest(targetUserId),
      'Friend request rejected.',
      'Failed to reject friend request.'
    );
  }

  cancelFriendRequest(targetUserId: string): void {
    this.runFriendAction(
      () => this.friendService.cancelRequest(targetUserId),
      'Friend request cancelled.',
      'Failed to cancel friend request.'
    );
  }

  unfriendUser(targetUserId: string): void {
    this.runFriendAction(
      () => this.friendService.unfriend(targetUserId),
      'Friend removed.',
      'Failed to remove friend.'
    );
  }

  private runFriendAction(
    invoke: () => Observable<FriendshipStatusResponse>,
    successMessage: string,
    fallbackError: string
  ): void {
    if (this.friendBusy()) {
      return;
    }

    this.friendBusy.set(true);
    this.statusMessage.set(null);
    this.errorMessage.set(null);

    invoke().subscribe({
      next: (res) => {
        this.friendshipStatus.set(res.status);
        this.statusMessage.set(successMessage);
        this.friendBusy.set(false);
      },
      error: (err) => {
        this.friendBusy.set(false);
        if (err?.status === 401) {
          this.errorMessage.set('Your session expired. Sign in again to continue.');
        } else if (err?.status === 403) {
          this.errorMessage.set(err?.error?.message ?? 'You do not have permission to perform this action.');
        } else if (err?.status === 404) {
          this.errorMessage.set(err?.error?.message ?? 'This user or friend request is no longer available.');
        } else {
          this.errorMessage.set(err?.error?.message ?? fallbackError);
        }
      }
    });
  }

  private isHttpUrl(value: string): boolean {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  logout(): void {
    this.authService.logout();
    void this.router.navigate(['/login']);
  }
}
