import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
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
  imports: [CommonModule, FormsModule, RouterLink, AvatarComponent, SkeletonComponent, EmptyStateComponent],
  template: `
    @if (loadingProfile()) {
      <app-skeleton variant="card" [count]="1" />
    } @else if (profileError()) {
      <div class="error-banner" role="alert">
        <span>{{ profileError() }}</span>
        <a class="secondary" routerLink="/feed">Back to feed</a>
      </div>
    } @else if (profileUser(); as user) {
      <section class="card profile-card" aria-label="Profile header">
        <div
          class="cover cover-banner profile-cover"
          [class.has-cover]="!!getSafeCoverBackground(user.coverUrl)"
          [style.backgroundImage]="getSafeCoverBackground(user.coverUrl)"
        ></div>

        <div class="identity profile-details">
          <app-avatar
            [src]="getSafeAvatarUrl(user.avatarUrl)"
            [name]="user.displayName || user.username"
            size="xl"
          />

          <div class="profile-meta">
            <h1>{{ user.displayName || user.username }}</h1>
            <div class="profile-handle">@{{ user.username }}</div>
          </div>

          <div class="profile-action-group">
            @if (isOwnProfile()) {
              <button
                type="button"
                [class]="editing() ? 'secondary' : 'primary'"
                [attr.aria-expanded]="editing()"
                (click)="toggleEdit()"
              >
                {{ editing() ? 'Close editor' : 'Edit profile' }}
              </button>
            } @else if (authService.isAuthenticated()) {
              @if (friendshipStatus() === 'None') {
                <button
                  type="button"
                  class="secondary friend-btn-primary"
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
                  class="secondary"
                  [disabled]="friendBusy()"
                  (click)="unfriendUser(user.id)"
                >
                  Unfriend
                </button>
              }
            }
          </div>
        </div>

        <div class="profile-tabs" role="tablist" aria-label="Profile sections">
          <button
            id="profile-tab-posts"
            type="button"
            role="tab"
            class="profile-tab"
            [class.active]="activeTab() === 'posts'"
            [attr.aria-selected]="activeTab() === 'posts'"
            [attr.tabindex]="activeTab() === 'posts' ? 0 : -1"
            aria-controls="profile-panel-posts"
            (click)="activeTab.set('posts')"
            (keydown)="onTabKeydown($event, 'posts')"
          >
            Posts
          </button>
          <button
            id="profile-tab-about"
            type="button"
            role="tab"
            class="profile-tab"
            [class.active]="activeTab() === 'about'"
            [attr.aria-selected]="activeTab() === 'about'"
            [attr.tabindex]="activeTab() === 'about' ? 0 : -1"
            aria-controls="profile-panel-about"
            (click)="activeTab.set('about')"
            (keydown)="onTabKeydown($event, 'about')"
          >
            About
          </button>
        </div>
      </section>

      @if (statusMessage()) {
        <div class="notice status-banner" role="status">{{ statusMessage() }}</div>
      }
      @if (errorMessage()) {
        <div id="profile-edit-error" class="error-banner" role="alert">
          <span>{{ errorMessage() }}</span>
        </div>
      }

      @if (isOwnProfile() && editing()) {
        <section id="profile-edit-section" class="card profile-edit-card" aria-label="Edit profile">
          <h2 class="title">Edit profile details</h2>
          <form class="edit-form" (ngSubmit)="saveProfile()" novalidate>
            <label class="field" for="profile-display-name">
              <span class="field-label">Display name</span>
              <input
                id="profile-display-name"
                class="query"
                type="text"
                name="displayName"
                [(ngModel)]="displayName"
                maxlength="100"
                required
                [attr.aria-invalid]="invalidField() === 'displayName' ? 'true' : null"
                [attr.aria-describedby]="invalidField() === 'displayName' && errorMessage() ? 'profile-edit-error' : null"
                placeholder="Your display name"
              />
            </label>
            <label class="field" for="profile-avatar-url">
              <span class="field-label">Avatar URL</span>
              <input
                id="profile-avatar-url"
                class="query"
                type="url"
                name="avatarUrl"
                [(ngModel)]="avatarUrl"
                maxlength="500"
                [attr.aria-invalid]="invalidField() === 'avatarUrl' ? 'true' : null"
                [attr.aria-describedby]="invalidField() === 'avatarUrl' && errorMessage() ? 'profile-edit-error' : null"
                placeholder="https://example.com/avatar.png"
              />
            </label>
            <label class="field" for="profile-cover-url">
              <span class="field-label">Cover image URL</span>
              <input
                id="profile-cover-url"
                class="query"
                type="url"
                name="coverUrl"
                [(ngModel)]="coverUrl"
                maxlength="500"
                [attr.aria-invalid]="invalidField() === 'coverUrl' ? 'true' : null"
                [attr.aria-describedby]="invalidField() === 'coverUrl' && errorMessage() ? 'profile-edit-error' : null"
                placeholder="https://example.com/cover.png"
              />
            </label>
            <label class="field" for="profile-bio">
              <div class="field-label-row">
                <span class="field-label">Bio</span>
                <span class="field-hint">{{ bio.length }} / 500</span>
              </div>
              <textarea
                id="profile-bio"
                class="query"
                name="bio"
                [(ngModel)]="bio"
                rows="3"
                maxlength="500"
                placeholder="Tell your community a little about yourself"
              ></textarea>
            </label>
            <div class="edit-actions">
              <button type="button" class="secondary" (click)="logout()">Log Out</button>
              <div class="edit-actions-right">
                <button type="button" class="secondary" [disabled]="saving()" (click)="cancelEdit()">
                  Cancel
                </button>
                <button type="submit" class="primary" [disabled]="saving()">
                  {{ saving() ? 'Saving...' : 'Save profile' }}
                </button>
              </div>
            </div>
          </form>
        </section>
      }

      @if (activeTab() === 'posts') {
        <div id="profile-panel-posts" role="tabpanel" aria-labelledby="profile-tab-posts" class="profile-grid">
          <aside class="card profile-intro-card" aria-label="Profile intro">
            <h2 class="title">Intro</h2>
            <p class="profile-bio">{{ user.bio || 'No bio added yet.' }}</p>
            <div class="line"></div>
            <ul class="intro-meta-list">
              <li class="intro-meta-item">
                <span class="intro-meta-icon" aria-hidden="true">◎</span>
                <span>@{{ user.username }}</span>
              </li>
              <li class="intro-meta-item">
                <span class="intro-meta-icon" aria-hidden="true">♡</span>
                <span>Joined {{ user.createdAtUtc | date: 'MMMM yyyy' }}</span>
              </li>
              @if (!loadingTimeline() && !timelineError()) {
                <li class="intro-meta-item">
                  <span class="intro-meta-icon" aria-hidden="true">▤</span>
                  <span>{{ timelineTotalCount() }} {{ timelineTotalCount() === 1 ? 'post' : 'posts' }}</span>
                </li>
              }
            </ul>
          </aside>

          <div class="profile-timeline-col">
            @if (loadingTimeline()) {
              <app-skeleton variant="post" [count]="2" />
            } @else if (timelineError()) {
              <div class="error-banner" role="alert">
                <span>{{ timelineError() }}</span>
                <button type="button" class="secondary" (click)="retryTimeline()">Retry</button>
              </div>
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
                      [src]="post.authorId === user.id ? getSafeAvatarUrl(user.avatarUrl) : null"
                      [name]="post.authorDisplayName || post.authorUsername"
                      size="md"
                    />
                    <div class="grow">
                      <div class="name">{{ post.authorDisplayName || post.authorUsername }}</div>
                      <div class="small">
                        <time [attr.datetime]="post.createdAtUtc">{{ post.createdAtUtc | date: 'mediumDate' }}</time>
                        ·
                        <span class="audience-badge">{{ formatAudience(post.audience) }}</span>
                        @if (post.isEdited) {
                          <span> · Edited</span>
                        }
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
                        [disabled]="likingPostId() === post.id"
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

              @if (timelineHasMore()) {
                <div class="pagination-row">
                  @if (loadMoreError()) {
                    <div class="error-banner load-more-error" role="alert">
                      <span>{{ loadMoreError() }}</span>
                      <button type="button" class="secondary" (click)="loadMoreTimeline()">Retry</button>
                    </div>
                  } @else if (loadingMoreTimeline()) {
                    <app-skeleton variant="post" [count]="1" />
                  } @else {
                    <button type="button" class="secondary" (click)="loadMoreTimeline()">
                      Load more posts
                    </button>
                  }
                </div>
              }
            }
          </div>
        </div>
      } @else {
        <section id="profile-panel-about" role="tabpanel" aria-labelledby="profile-tab-about" class="card profile-about-card">
          <h2 class="title">About</h2>
          <dl class="about-list">
            <div class="about-item">
              <dt>Bio</dt>
              <dd>{{ user.bio || 'No bio added yet.' }}</dd>
            </div>
            <div class="about-item">
              <dt>Display name</dt>
              <dd>{{ user.displayName || user.username }}</dd>
            </div>
            <div class="about-item">
              <dt>Username</dt>
              <dd>@{{ user.username }}</dd>
            </div>
            @if (isOwnProfile() && user.email) {
              <div class="about-item">
                <dt>Email</dt>
                <dd>{{ user.email }}</dd>
              </div>
            }
            <div class="about-item">
              <dt>Joined</dt>
              <dd>{{ user.createdAtUtc | date: 'mediumDate' }}</dd>
            </div>
          </dl>
        </section>
      }
    }
  `,
  styles: [`
    :host {
      display: block;
      min-width: 0;
    }

    .profile-card {
      padding: 0;
      overflow: hidden;
    }

    .profile-card .profile-cover {
      height: 210px;
      margin: 0;
      border-radius: 0;
      background: var(--cover-gradient);
      background-size: cover;
      background-position: center;
    }

    .profile-details {
      padding: 0 23px 16px;
      display: flex;
      align-items: flex-end;
      flex-wrap: wrap;
      gap: 16px;
      min-width: 0;
    }

    .profile-details app-avatar {
      margin-top: -26px;
      flex-shrink: 0;
    }

    .profile-meta {
      flex: 1 1 120px;
      min-width: 0;
      padding-top: 12px;
    }

    .profile-meta h1 {
      margin: 0 0 4px;
      font-size: 24px;
      line-height: 1.2;
      letter-spacing: -0.7px;
      font-weight: 800;
      overflow-wrap: anywhere;
    }

    .profile-handle {
      color: var(--muted);
      font-size: 13px;
      overflow-wrap: anywhere;
    }

    .profile-action-group {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
      flex-wrap: wrap;
      padding-top: 10px;
    }

    .profile-tabs {
      display: flex;
      gap: 25px;
      padding: 0 20px;
      border-top: 1px solid var(--line);
      overflow-x: auto;
      scrollbar-width: thin;
    }

    .profile-tab {
      padding: 14px 2px;
      font-weight: 750;
      font-size: 14px;
      color: var(--muted);
      border-bottom: 3px solid transparent;
      white-space: nowrap;
      min-height: 48px;
      display: inline-flex;
      align-items: center;
      transition: color 0.15s ease, border-color 0.15s ease;
    }

    .profile-tab:hover {
      color: var(--brand-text);
    }

    .profile-tab.active {
      color: var(--brand-text);
      border-bottom-color: var(--brand);
    }

    .profile-tab:focus-visible {
      outline: 3px solid var(--brand);
      outline-offset: -3px;
      border-radius: 6px;
    }

    .status-banner {
      margin-bottom: 16px;
      font-weight: 650;
    }

    .profile-edit-card {
      min-width: 0;
    }

    .edit-form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
    }

    .field-label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .field-label {
      font-size: 13px;
      font-weight: 700;
      color: var(--ink);
    }

    .field-hint {
      font-size: 12px;
      color: var(--muted);
    }

    .edit-form textarea.query {
      resize: vertical;
      min-height: 88px;
      line-height: 1.45;
    }

    .edit-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding-top: 4px;
    }

    .edit-actions-right {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .edit-form input[aria-invalid='true'],
    .edit-form textarea[aria-invalid='true'] {
      border-color: var(--err-border);
    }

    .profile-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
      gap: 16px;
      align-items: start;
    }

    .profile-intro-card {
      min-width: 0;
      position: sticky;
      top: 90px;
    }

    .profile-bio {
      margin: 0;
      font-size: 14px;
      line-height: 1.5;
      color: var(--ink);
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }

    .intro-meta-list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .intro-meta-item {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 13px;
      color: var(--muted);
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .intro-meta-icon {
      width: 18px;
      text-align: center;
      flex-shrink: 0;
      color: var(--muted);
    }

    .profile-timeline-col {
      min-width: 0;
    }

    .timeline-post {
      min-width: 0;
    }

    .timeline-post .post-content {
      margin: 14px 0;
      font-size: 14.5px;
      line-height: 1.55;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }

    .timeline-post .stats {
      gap: 8px;
      flex-wrap: wrap;
    }

    .timeline-post .actions button {
      white-space: nowrap;
      font-size: 13.5px;
    }

    .pagination-row {
      display: flex;
      justify-content: center;
      padding: 4px 0 12px;
    }

    .pagination-row app-skeleton {
      width: 100%;
    }

    .load-more-error {
      width: 100%;
      margin-bottom: 0;
    }

    .profile-about-card {
      min-width: 0;
    }

    .about-list {
      display: grid;
      gap: 0;
      margin: 0;
      padding: 0;
    }

    .about-item {
      display: grid;
      gap: 3px;
      min-width: 0;
      padding: 12px 0;
      border-top: 1px solid var(--line);
    }

    .about-item:last-child {
      padding-bottom: 0;
    }

    .about-item dt {
      font-size: 12px;
      font-weight: 700;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }

    .about-item dd {
      margin: 0;
      font-size: 14px;
      color: var(--ink);
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }

    @media (max-width: 900px) {
      .profile-intro-card,
      .timeline-post,
      .profile-about-card,
      .profile-edit-card {
        padding: 16px;
      }
    }

    @media (max-width: 767px) {
      .profile-card .profile-cover {
        height: 145px;
      }

      .profile-details {
        padding: 0 15px 14px;
        gap: 10px;
        flex-wrap: wrap;
      }

      .profile-details app-avatar {
        margin-top: -26px;
      }

      .profile-meta {
        flex: 1 1 115px;
        padding-top: 10px;
      }

      .profile-meta h1 {
        font-size: 19px;
      }

      .profile-action-group {
        padding-top: 4px;
      }

      .profile-action-group .primary,
      .profile-action-group .secondary {
        padding: 8px 12px;
        font-size: 13px;
      }

      .profile-tabs {
        gap: 16px;
        padding: 0 14px;
      }

      .profile-grid {
        display: block;
      }

      .profile-intro-card {
        position: static;
        margin-bottom: 12px;
      }

      .timeline-post {
        margin-bottom: 12px;
      }
    }
  `]
})
export class ProfileComponent implements OnInit {
  readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly friendService = inject(FriendService);
  private readonly postService = inject(PostService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly timelinePageSize = 50;

  private editQueryRequested = false;
  private isOtherUserRoute = false;
  private profileRequestSeq = 0;
  private timelineRequestSeq = 0;
  private friendStatusRequestSeq = 0;

  private readonly displayNameSignal = signal('');
  private readonly avatarUrlSignal = signal('');
  private readonly coverUrlSignal = signal('');
  private readonly bioSignal = signal('');

  get displayName(): string {
    return this.displayNameSignal();
  }

  set displayName(value: string) {
    this.displayNameSignal.set(value);
  }

  get avatarUrl(): string {
    return this.avatarUrlSignal();
  }

  set avatarUrl(value: string) {
    this.avatarUrlSignal.set(value);
  }

  get coverUrl(): string {
    return this.coverUrlSignal();
  }

  set coverUrl(value: string) {
    this.coverUrlSignal.set(value);
  }

  get bio(): string {
    return this.bioSignal();
  }

  set bio(value: string) {
    this.bioSignal.set(value);
  }

  readonly activeTab = signal<ProfileTab>('posts');
  readonly editing = signal(false);
  readonly profileUser = signal<UserProfile | null>(null);
  readonly timelinePosts = signal<PostResponse[]>([]);
  readonly timelineTotalCount = signal(0);
  readonly timelineNextCursor = signal<string | null>(null);
  readonly timelineHasMore = signal(false);
  readonly loadingProfile = signal(true);
  readonly loadingTimeline = signal(true);
  readonly loadingMoreTimeline = signal(false);
  readonly timelineError = signal<string | null>(null);
  readonly loadMoreError = signal<string | null>(null);
  readonly profileError = signal<string | null>(null);
  readonly statusMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly invalidField = signal<'displayName' | 'avatarUrl' | 'coverUrl' | null>(null);
  readonly saving = signal(false);
  readonly likingPostId = signal<string | null>(null);
  readonly friendshipStatus = signal<FriendshipStatus>('None');
  readonly friendBusy = signal(false);

  readonly isOwnProfile = computed(() => {
    const profile = this.profileUser();
    const current = this.authService.currentUser();
    return !!profile && !!current && profile.id === current.id;
  });

  getSafeAvatarUrl(avatarUrl: string | null | undefined): string | null {
    const trimmed = avatarUrl?.trim();
    if (!trimmed) {
      return null;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
      }
      return parsed.href;
    } catch {
      return null;
    }
  }

  getSafeCoverBackground(coverUrl: string | null | undefined): string | null {
    const safeUrl = this.getSafeAvatarUrl(coverUrl);
    if (!safeUrl) {
      return null;
    }
    const escaped = safeUrl.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return `url("${escaped}")`;
  }

  private isValidOptionalHttpUrl(value: string): boolean {
    const trimmed = value.trim();
    if (!trimmed) {
      return true;
    }
    return this.getSafeAvatarUrl(trimmed) !== null;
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
    this.route.queryParamMap?.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((qp) => {
      this.editQueryRequested = qp.get('edit') === '1';
      if (this.editQueryRequested && !this.isOtherUserRoute && this.isOwnProfile()) {
        if (!this.editing()) {
          const current = this.profileUser();
          if (current) {
            this.syncFormFromProfile(current);
          }
          this.editing.set(true);
        }
      } else if (this.isOtherUserRoute || !this.editQueryRequested || !this.authService.isAuthenticated()) {
        this.editing.set(false);
      }
    });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const routeUserId = params.get('id');
      this.statusMessage.set(null);
      this.errorMessage.set(null);
      this.invalidField.set(null);
      this.profileError.set(null);
      this.timelineError.set(null);
      this.loadMoreError.set(null);
      this.activeTab.set('posts');
      this.likingPostId.set(null);
      this.friendshipStatus.set('None');
      this.friendBusy.set(false);
      this.profileRequestSeq++;
      this.timelineRequestSeq++;
      this.friendStatusRequestSeq++;

      if (routeUserId && routeUserId !== this.authService.currentUser()?.id) {
        this.isOtherUserRoute = true;
        this.editing.set(false);
        if (this.authService.isAuthenticated()) {
          const statusReqId = this.friendStatusRequestSeq;
          this.friendService.getStatus(routeUserId).subscribe({
            next: (res) => {
              if (statusReqId === this.friendStatusRequestSeq) {
                this.friendshipStatus.set(res.status);
              }
            },
            error: () => {
              if (statusReqId === this.friendStatusRequestSeq) {
                this.friendshipStatus.set('None');
              }
            }
          });
        }
        this.loadOtherUserProfile(routeUserId);
      } else {
        this.isOtherUserRoute = false;
        this.editing.set(this.editQueryRequested && this.authService.isAuthenticated());
        this.loadOwnProfile();
      }
    });
  }

  toggleEdit(): void {
    if (!this.isOwnProfile()) {
      return;
    }
    this.statusMessage.set(null);
    this.errorMessage.set(null);
    this.invalidField.set(null);
    const next = !this.editing();
    this.editing.set(next);
    if (next) {
      const current = this.profileUser();
      if (current) {
        this.syncFormFromProfile(current);
      }
    }
  }

  cancelEdit(): void {
    this.editing.set(false);
    this.errorMessage.set(null);
    this.invalidField.set(null);
    const current = this.profileUser();
    if (current) {
      this.syncFormFromProfile(current);
    }
  }

  onTabKeydown(event: KeyboardEvent, current: ProfileTab): void {
    let nextTab: ProfileTab | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      nextTab = current === 'posts' ? 'about' : 'posts';
    } else if (event.key === 'Home') {
      nextTab = 'posts';
    } else if (event.key === 'End') {
      nextTab = 'about';
    }
    if (!nextTab) {
      return;
    }
    event.preventDefault();
    this.activeTab.set(nextTab);
    const targetId = nextTab === 'posts' ? 'profile-tab-posts' : 'profile-tab-about';
    if (typeof document !== 'undefined') {
      document.getElementById(targetId)?.focus();
    }
  }

  private loadOwnProfile(): void {
    const reqId = this.profileRequestSeq;
    const current = this.authService.currentUser();
    if (current) {
      const needsInitialSync = this.profileUser()?.id !== current.id;
      this.applyProfile(current, !this.editing() || needsInitialSync);
      this.loadingProfile.set(false);
      this.loadTimeline(current.id);
    } else {
      this.loadingProfile.set(true);
    }

    this.authService.loadMe().subscribe({
      next: (user) => {
        if (reqId !== this.profileRequestSeq) {
          return;
        }
        const changedUser = !current || user.id !== current.id || this.profileUser()?.id !== user.id;
        this.applyProfile(user, !this.editing() || changedUser);
        this.loadingProfile.set(false);
        if (changedUser) {
          this.loadTimeline(user.id);
        }
      },
      error: (err) => {
        if (reqId !== this.profileRequestSeq) {
          return;
        }
        this.loadingProfile.set(false);
        const isUnauthorized = err?.status === 401 || err?.status === 403;
        if (isUnauthorized || !current) {
          this.authService.logout();
          void this.router.navigate(['/login']);
        } else {
          this.errorMessage.set('Unable to refresh profile details right now.');
        }
      }
    });
  }

  private loadOtherUserProfile(userId: string): void {
    const reqId = this.profileRequestSeq;
    this.loadingProfile.set(true);
    this.authService.getUserProfile(userId).subscribe({
      next: (user) => {
        if (reqId !== this.profileRequestSeq) {
          return;
        }
        this.applyProfile(user);
        this.loadingProfile.set(false);
        this.loadTimeline(user.id);
      },
      error: () => {
        if (reqId !== this.profileRequestSeq) {
          return;
        }
        this.profileUser.set(null);
        this.timelinePosts.set([]);
        this.timelineTotalCount.set(0);
        this.timelineNextCursor.set(null);
        this.timelineHasMore.set(false);
        this.loadingTimeline.set(false);
        this.loadingProfile.set(false);
        this.profileError.set('User profile could not be found.');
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
    const reqId = this.timelineRequestSeq;
    this.likingPostId.set(post.id);
    this.errorMessage.set(null);
    request$.subscribe({
      next: (res) => {
        if (reqId !== this.timelineRequestSeq) {
          return;
        }
        this.timelinePosts.update((posts) =>
          posts.map((p) =>
            p.id === post.id
              ? { ...p, likeCount: res.likeCount, isLikedByCurrentUser: res.isLikedByCurrentUser }
              : p
          )
        );
        this.likingPostId.set(null);
      },
      error: () => {
        if (reqId !== this.timelineRequestSeq) {
          return;
        }
        this.likingPostId.set(null);
        this.errorMessage.set('Failed to update like.');
      }
    });
  }

  openPostInFeed(postId: string): void {
    void this.router.navigate(['/feed'], { fragment: `post-${postId}` });
  }

  retryTimeline(): void {
    const user = this.profileUser();
    if (user) {
      this.loadTimeline(user.id);
    }
  }

  loadMoreTimeline(): void {
    const user = this.profileUser();
    const cursor = this.timelineNextCursor();
    if (!user || !cursor || !this.timelineHasMore() || this.loadingTimeline() || this.loadingMoreTimeline()) {
      return;
    }
    const reqId = this.timelineRequestSeq;
    this.loadingMoreTimeline.set(true);
    this.loadMoreError.set(null);
    this.postService.getFeed(this.timelinePageSize, 0, user.id, cursor).subscribe({
      next: (feed) => {
        if (reqId !== this.timelineRequestSeq) {
          return;
        }
        this.timelinePosts.update((current) => this.deduplicatePosts([...current, ...feed.posts]));
        if (typeof feed.totalCount === 'number') {
          this.timelineTotalCount.set(feed.totalCount);
        }
        this.timelineNextCursor.set(feed.nextCursor ?? null);
        this.timelineHasMore.set(Boolean(feed.hasMore && feed.nextCursor));
        this.loadingMoreTimeline.set(false);
      },
      error: () => {
        if (reqId !== this.timelineRequestSeq) {
          return;
        }
        this.loadingMoreTimeline.set(false);
        this.loadMoreError.set('Unable to load more posts right now.');
      }
    });
  }

  private loadTimeline(userId: string): void {
    const reqId = ++this.timelineRequestSeq;
    this.loadingTimeline.set(true);
    this.loadingMoreTimeline.set(false);
    this.timelineError.set(null);
    this.loadMoreError.set(null);
    this.timelineNextCursor.set(null);
    this.timelineHasMore.set(false);

    this.postService.getFeed(this.timelinePageSize, 0, userId).subscribe({
      next: (feed) => {
        if (reqId !== this.timelineRequestSeq) {
          return;
        }
        const posts = this.deduplicatePosts(feed.posts);
        this.timelinePosts.set(posts);
        this.timelineTotalCount.set(typeof feed.totalCount === 'number' ? feed.totalCount : posts.length);
        this.timelineNextCursor.set(feed.nextCursor ?? null);
        this.timelineHasMore.set(Boolean(feed.hasMore && feed.nextCursor));
        this.loadingTimeline.set(false);
      },
      error: () => {
        if (reqId !== this.timelineRequestSeq) {
          return;
        }
        this.timelinePosts.set([]);
        this.timelineTotalCount.set(0);
        this.loadingTimeline.set(false);
        this.timelineError.set('Unable to load timeline posts right now.');
      }
    });
  }

  private deduplicatePosts(items: PostResponse[]): PostResponse[] {
    const seen = new Set<string>();
    const result: PostResponse[] = [];
    for (const item of items) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        result.push(item);
      }
    }
    return result;
  }

  private applyProfile(user: UserProfile, syncForm = true): void {
    this.profileUser.set(user);
    if (syncForm) {
      this.syncFormFromProfile(user);
    }
  }

  private syncFormFromProfile(user: UserProfile): void {
    this.displayName = user.displayName;
    this.avatarUrl = user.avatarUrl ?? '';
    this.coverUrl = user.coverUrl ?? '';
    this.bio = user.bio ?? '';
  }

  saveProfile(): void {
    if (!this.isOwnProfile() || this.saving()) {
      return;
    }

    this.statusMessage.set(null);
    this.errorMessage.set(null);
    this.invalidField.set(null);

    const trimmedDisplayName = this.displayName.trim();
    if (!trimmedDisplayName) {
      this.invalidField.set('displayName');
      this.errorMessage.set('Display name is required.');
      this.focusField('profile-display-name');
      return;
    }
    if (!this.isValidOptionalHttpUrl(this.avatarUrl)) {
      this.invalidField.set('avatarUrl');
      this.errorMessage.set('Avatar URL must be a valid http:// or https:// URL.');
      this.focusField('profile-avatar-url');
      return;
    }
    if (!this.isValidOptionalHttpUrl(this.coverUrl)) {
      this.invalidField.set('coverUrl');
      this.errorMessage.set('Cover image URL must be a valid http:// or https:// URL.');
      this.focusField('profile-cover-url');
      return;
    }

    this.saving.set(true);

    this.authService
      .updateProfile({
        displayName: trimmedDisplayName,
        avatarUrl: this.avatarUrl.trim() || null,
        coverUrl: this.coverUrl.trim() || null,
        bio: this.bio.trim() || null
      })
      .subscribe({
        next: (updated) => {
          this.applyProfile(updated);
          this.saving.set(false);
          this.editing.set(false);
          this.invalidField.set(null);
          this.statusMessage.set('Profile updated.');
        },
        error: (err) => {
          this.saving.set(false);
          this.errorMessage.set(err?.error?.message ?? 'Failed to update profile.');
        }
      });
  }

  private focusField(elementId: string): void {
    if (typeof document !== 'undefined') {
      document.getElementById(elementId)?.focus();
    }
  }

  private canMutateFriendship(targetUserId: string): boolean {
    return (
      !this.friendBusy() &&
      this.authService.isAuthenticated() &&
      !this.isOwnProfile() &&
      this.profileUser()?.id === targetUserId
    );
  }

  sendFriendRequest(targetUserId: string): void {
    if (!this.canMutateFriendship(targetUserId)) {
      return;
    }
    this.friendBusy.set(true);
    this.errorMessage.set(null);
    this.friendService.sendRequest(targetUserId).subscribe({
      next: (res) => {
        if (this.profileUser()?.id === targetUserId) {
          this.friendshipStatus.set(res.status);
          this.friendBusy.set(false);
        }
      },
      error: () => {
        if (this.profileUser()?.id === targetUserId) {
          this.friendBusy.set(false);
          this.errorMessage.set('Could not send friend request.');
        }
      }
    });
  }

  acceptFriendRequest(targetUserId: string): void {
    if (!this.canMutateFriendship(targetUserId)) {
      return;
    }
    this.friendBusy.set(true);
    this.errorMessage.set(null);
    this.friendService.acceptRequest(targetUserId).subscribe({
      next: (res) => {
        if (this.profileUser()?.id === targetUserId) {
          this.friendshipStatus.set(res.status);
          this.friendBusy.set(false);
        }
      },
      error: () => {
        if (this.profileUser()?.id === targetUserId) {
          this.friendBusy.set(false);
          this.errorMessage.set('Could not accept friend request.');
        }
      }
    });
  }

  rejectFriendRequest(targetUserId: string): void {
    if (!this.canMutateFriendship(targetUserId)) {
      return;
    }
    this.friendBusy.set(true);
    this.errorMessage.set(null);
    this.friendService.rejectRequest(targetUserId).subscribe({
      next: (res) => {
        if (this.profileUser()?.id === targetUserId) {
          this.friendshipStatus.set(res.status);
          this.friendBusy.set(false);
        }
      },
      error: () => {
        if (this.profileUser()?.id === targetUserId) {
          this.friendBusy.set(false);
          this.errorMessage.set('Could not reject friend request.');
        }
      }
    });
  }

  cancelFriendRequest(targetUserId: string): void {
    if (!this.canMutateFriendship(targetUserId)) {
      return;
    }
    this.friendBusy.set(true);
    this.errorMessage.set(null);
    this.friendService.cancelRequest(targetUserId).subscribe({
      next: (res) => {
        if (this.profileUser()?.id === targetUserId) {
          this.friendshipStatus.set(res.status);
          this.friendBusy.set(false);
        }
      },
      error: () => {
        if (this.profileUser()?.id === targetUserId) {
          this.friendBusy.set(false);
          this.errorMessage.set('Could not cancel friend request.');
        }
      }
    });
  }

  unfriendUser(targetUserId: string): void {
    if (!this.canMutateFriendship(targetUserId)) {
      return;
    }
    this.friendBusy.set(true);
    this.errorMessage.set(null);
    this.friendService.unfriend(targetUserId).subscribe({
      next: (res) => {
        if (this.profileUser()?.id === targetUserId) {
          this.friendshipStatus.set(res.status);
          this.friendBusy.set(false);
        }
      },
      error: () => {
        if (this.profileUser()?.id === targetUserId) {
          this.friendBusy.set(false);
          this.errorMessage.set('Could not remove friend.');
        }
      }
    });
  }

  logout(): void {
    this.authService.logout();
    void this.router.navigate(['/login']);
  }
}
