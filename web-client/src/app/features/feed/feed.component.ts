import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CommentResponse, PostAudience, PostResponse } from '../../core/models/post.models';
import { AuthService } from '../../core/services/auth.service';
import { PostService } from '../../core/services/post.service';
import { AvatarComponent } from '../../shared/components/avatar/avatar.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';

@Component({
  selector: 'app-feed',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, AvatarComponent, SkeletonComponent, EmptyStateComponent],
  template: `
    <section class="social-page feed-container">
      <header class="social-page-header feed-header">
        <div>
          <h1>News Feed</h1>
          <p class="social-subtitle">Latest posts from people across the community</p>
        </div>
        <button
          type="button"
          class="social-btn social-btn-secondary social-btn-sm"
          (click)="loadFeed()"
          [disabled]="loading()"
        >
          {{ loading() ? 'Refreshing...' : 'Refresh' }}
        </button>
      </header>

      @if (authService.isAuthenticated()) {
        <form class="social-card composer-card" (ngSubmit)="createPost()" aria-label="Create a post">
          <div class="composer-top">
            <app-avatar
              [src]="authService.currentUser()?.avatarUrl"
              [name]="authService.currentUser()?.displayName || authService.currentUser()?.username || 'User'"
              size="md"
            />
            <div class="composer-field">
              <label for="new-post-content" class="sr-only">Share a post</label>
              <textarea
                id="new-post-content"
                name="newPostContent"
                class="social-textarea composer-textarea"
                rows="3"
                maxlength="2000"
                [(ngModel)]="newContent"
                placeholder="What's on your mind?"
                [disabled]="submitting()"
              ></textarea>
            </div>
          </div>

          <div class="social-divider" aria-hidden="true"></div>

          <div class="composer-footer">
            <div class="composer-controls">
              <label for="new-post-audience" class="sr-only">Post audience</label>
              <select
                id="new-post-audience"
                name="newPostAudience"
                class="social-select audience-select"
                [(ngModel)]="newAudience"
                [disabled]="submitting()"
              >
                <option value="Public">Public</option>
                <option value="Friends">Friends</option>
                <option value="OnlyMe">Only Me</option>
              </select>
              <span class="char-count">{{ newContent.trim().length }} / 2000</span>
            </div>
            <button
              type="submit"
              class="social-btn social-btn-primary"
              [disabled]="submitting() || !newContent.trim()"
            >
              {{ submitting() ? 'Posting...' : 'Post' }}
            </button>
          </div>
        </form>
      } @else {
        <div class="social-banner social-banner-info">
          <a routerLink="/login">Sign in</a> or <a routerLink="/register">create an account</a> to publish, like, edit, or comment on posts.
        </div>
      }

      @if (errorMessage()) {
        <div class="social-banner social-banner-error" role="alert">
          {{ errorMessage() }}
        </div>
      }

      @if (loading() && posts().length === 0) {
        <app-skeleton variant="post" [count]="3" />
      } @else if (!errorMessage() && posts().length === 0) {
        <app-empty-state
          title="No posts yet"
          message="Be the first to share something with the community."
        />
      }

      <div class="post-list">
        @for (post of posts(); track post.id) {
          <article class="social-card post-card">
            <header class="post-card-header">
              <div class="post-author-row">
                <a [routerLink]="['/users', post.authorId]" [attr.aria-label]="'View ' + (post.authorDisplayName || post.authorUsername) + ' profile'">
                  <app-avatar [name]="post.authorDisplayName || post.authorUsername" size="md" />
                </a>
                <div class="post-author-info">
                  <div class="post-author-name">
                    <a class="post-author-link" [routerLink]="['/users', post.authorId]">
                      {{ post.authorDisplayName }}
                    </a>
                    <span class="post-handle">&#64;{{ post.authorUsername }}</span>
                  </div>
                  <div class="post-meta-line">
                    <time [attr.datetime]="post.createdAtUtc">
                      {{ post.createdAtUtc | date: 'medium' }}
                    </time>
                    @if (post.isEdited) {
                      <span>&middot; Edited</span>
                    }
                    <span class="social-badge audience-badge" [attr.data-audience]="post.audience">
                      {{ formatAudience(post.audience) }}
                    </span>
                  </div>
                </div>
              </div>

              @if (isOwner(post) && editingPostId() !== post.id) {
                <div class="post-owner-actions">
                  <button
                    type="button"
                    class="social-btn social-btn-ghost social-btn-sm"
                    (click)="startEdit(post)"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    class="social-btn social-btn-danger social-btn-sm"
                    (click)="deletePost(post.id)"
                    [disabled]="deletingPostId() === post.id"
                  >
                    {{ deletingPostId() === post.id ? 'Deleting...' : 'Delete' }}
                  </button>
                </div>
              }
            </header>

            @if (editingPostId() === post.id) {
              <div class="edit-box">
                <label class="sr-only" [attr.for]="'edit-post-' + post.id">Edit post content</label>
                <textarea
                  [id]="'edit-post-' + post.id"
                  class="social-textarea"
                  rows="3"
                  maxlength="2000"
                  [(ngModel)]="editContent"
                  [ngModelOptions]="{ standalone: true }"
                  [disabled]="savingEdit()"
                ></textarea>
                <div class="edit-actions">
                  <select
                    class="social-select audience-select"
                    [(ngModel)]="editAudience"
                    [ngModelOptions]="{ standalone: true }"
                    [disabled]="savingEdit()"
                    aria-label="Edit post audience"
                  >
                    <option value="Public">Public</option>
                    <option value="Friends">Friends</option>
                    <option value="OnlyMe">Only Me</option>
                  </select>
                  <div class="edit-btn-group">
                    <button
                      type="button"
                      class="social-btn social-btn-secondary social-btn-sm"
                      (click)="cancelEdit()"
                      [disabled]="savingEdit()"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      class="social-btn social-btn-primary social-btn-sm"
                      (click)="saveEdit(post.id)"
                      [disabled]="savingEdit() || !editContent.trim()"
                    >
                      {{ savingEdit() ? 'Saving...' : 'Save' }}
                    </button>
                  </div>
                </div>
              </div>
            } @else {
              <p class="post-body-text post-content">{{ post.content }}</p>
            }

            <div class="post-stats-row">
              <span>{{ post.likeCount }} {{ post.likeCount === 1 ? 'like' : 'likes' }}</span>
              <span>{{ post.commentCount }} {{ post.commentCount === 1 ? 'comment' : 'comments' }}</span>
            </div>

            <footer class="post-actions">
              <button
                type="button"
                class="action-btn btn-like"
                [class.liked]="post.isLikedByCurrentUser"
                (click)="toggleLike(post)"
                [disabled]="!authService.isAuthenticated() || likingPostId() === post.id"
                [attr.aria-pressed]="post.isLikedByCurrentUser"
              >
                <svg class="social-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3Zm0 0 4-7a2 2 0 0 1 3 1.7V10h4.5a2 2 0 0 1 1.9 2.5l-1.5 6A2 2 0 0 1 17 20H7" stroke-linejoin="round" />
                </svg>
                <span>{{ post.isLikedByCurrentUser ? 'Unlike' : 'Like' }}</span>
              </button>

              <button
                type="button"
                class="action-btn btn-comment"
                [class.active]="isCommentsExpanded(post.id)"
                (click)="toggleComments(post.id)"
                [attr.aria-expanded]="isCommentsExpanded(post.id)"
              >
                <svg class="social-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M21 12a8 8 0 0 1-8 8H7l-4 3v-7a8 8 0 1 1 18-4Z" stroke-linejoin="round" />
                </svg>
                <span>{{ isCommentsExpanded(post.id) ? 'Hide comments' : 'Comments' }}</span>
              </button>
            </footer>

            @if (isCommentsExpanded(post.id)) {
              <section class="comments-section" aria-label="Comments">
                @if (loadingCommentsPostId() === post.id) {
                  <p class="comments-empty">Loading comments...</p>
                } @else if ((commentsByPostId()[post.id] ?? []).length === 0) {
                  <p class="comments-empty">No comments yet. Start the conversation below.</p>
                } @else {
                  <ul class="comment-list">
                    @for (comment of commentsByPostId()[post.id] ?? []; track comment.id) {
                      <li class="comment-item">
                        <app-avatar
                          [name]="comment.authorDisplayName || comment.authorUsername"
                          size="sm"
                        />
                        <div class="comment-body">
                          <div class="comment-bubble">
                            <div class="comment-meta">
                              <a class="comment-author" [routerLink]="['/users', comment.authorId]">
                                {{ comment.authorDisplayName }}
                              </a>
                              <span class="post-handle">&#64;{{ comment.authorUsername }}</span>
                            </div>
                            <p class="comment-content">{{ comment.content }}</p>
                          </div>
                          <time class="comment-time" [attr.datetime]="comment.createdAtUtc">
                            {{ comment.createdAtUtc | date: 'short' }}
                          </time>
                        </div>
                      </li>
                    }
                  </ul>
                }

                @if (authService.isAuthenticated()) {
                  <form class="comment-form" (ngSubmit)="submitComment(post.id)">
                    <app-avatar
                      [src]="authService.currentUser()?.avatarUrl"
                      [name]="authService.currentUser()?.displayName || authService.currentUser()?.username || 'User'"
                      size="sm"
                    />
                    <input
                      type="text"
                      class="social-input comment-input"
                      maxlength="1000"
                      [ngModel]="commentDrafts()[post.id] ?? ''"
                      (ngModelChange)="updateCommentDraft(post.id, $event)"
                      [ngModelOptions]="{ standalone: true }"
                      placeholder="Write a comment..."
                      aria-label="Write a comment"
                      [disabled]="submittingCommentPostId() === post.id"
                    />
                    <button
                      type="submit"
                      class="social-btn social-btn-primary social-btn-sm"
                      [disabled]="submittingCommentPostId() === post.id || !(commentDrafts()[post.id] ?? '').trim()"
                    >
                      {{ submittingCommentPostId() === post.id ? 'Sending...' : 'Comment' }}
                    </button>
                  </form>
                }
              </section>
            }
          </article>
        }
      </div>

      @if (hasMore()) {
        <div #scrollSentinel class="feed-pagination">
          @if (loadingMore()) {
            <app-skeleton variant="post" [count]="1" />
          } @else {
            <button type="button" class="social-btn social-btn-secondary" (click)="loadMore()">
              Load more posts
            </button>
          }
        </div>
      }
    </section>
  `,
  styles: [`
    .composer-card, .post-card { padding: 1rem 1.1rem; }
    .post-card { transition: border-color 0.15s ease, box-shadow 0.15s ease; }
    .post-card:hover { border-color: var(--border-strong); }
    .composer-top { display: flex; align-items: flex-start; gap: 0.75rem; }
    .composer-field { flex: 1; min-width: 0; }
    .composer-textarea { resize: vertical; min-height: 76px; border-radius: var(--radius-lg); }
    .composer-footer, .edit-actions { display: flex; justify-content: space-between; align-items: center; gap: 0.65rem; flex-wrap: wrap; }
    .composer-controls, .edit-btn-group, .post-owner-actions { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; }
    .char-count { font-size: 0.82rem; color: var(--text-muted); }
    .post-list { display: flex; flex-direction: column; gap: 0.9rem; }
    .edit-box { margin-top: 0.75rem; display: flex; flex-direction: column; gap: 0.65rem; }
    .post-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.35rem; margin-top: 0.55rem; padding-top: 0.45rem; border-top: 1px solid var(--border-subtle); }
    .action-btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.45rem; padding: 0.5rem 0.65rem; border: none; border-radius: var(--radius-sm); background: transparent; color: var(--text-secondary); font-size: 0.9rem; font-weight: 600; cursor: pointer; transition: background-color 0.15s ease, color 0.15s ease; }
    .action-btn:hover:not(:disabled) { background: var(--bg-hover-soft); color: var(--text-primary); }
    .action-btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-like.liked, .btn-comment.active { color: var(--accent); background: var(--accent-soft); }
    .comments-section { margin-top: 0.65rem; padding-top: 0.75rem; border-top: 1px solid var(--border-subtle); display: flex; flex-direction: column; gap: 0.7rem; }
    .comment-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.6rem; }
    .comment-item { display: flex; align-items: flex-start; gap: 0.55rem; }
    .comment-body { flex: 1; min-width: 0; }
    .comment-bubble { background: var(--bg-subtle); border-radius: var(--radius-lg); padding: 0.5rem 0.8rem; }
    .comment-meta { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0.35rem; font-size: 0.85rem; }
    .comment-author { font-weight: 700; color: var(--text-primary); }
    .comment-author:hover { text-decoration: underline; }
    .comment-content { margin: 0.2rem 0 0; font-size: 0.9rem; color: var(--text-primary); white-space: pre-wrap; overflow-wrap: anywhere; }
    .comment-time { display: inline-block; margin: 0.2rem 0 0 0.6rem; font-size: 0.76rem; color: var(--text-muted); }
    .comments-empty { margin: 0; color: var(--text-muted); font-size: 0.88rem; }
    .comment-form { display: flex; align-items: center; gap: 0.5rem; }
    .comment-input { flex: 1; min-width: 0; border-radius: var(--radius-full); padding: 0.45rem 0.85rem; font-size: 0.9rem; }
    .feed-pagination { display: flex; justify-content: center; padding: 0.5rem 0 1rem; }
    @media (max-width: 479px) { .composer-card, .post-card { padding: 0.85rem; } .comment-form { flex-wrap: wrap; } }
  `]
})
export class FeedComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly postService = inject(PostService);
  readonly authService = inject(AuthService);
  private readonly pageSize = 10;
  private observer?: IntersectionObserver;
  private sentinelEl?: HTMLElement;

  @ViewChild('scrollSentinel')
  set scrollSentinel(el: ElementRef<HTMLElement> | undefined) {
    this.sentinelEl = el?.nativeElement;
    this.observeSentinel();
  }

  readonly posts = signal<PostResponse[]>([]);
  readonly loading = signal(false);
  readonly loadingMore = signal(false);
  readonly nextCursor = signal<string | null>(null);
  readonly hasMore = signal(false);
  readonly submitting = signal(false);
  readonly savingEdit = signal(false);
  readonly editingPostId = signal<string | null>(null);
  readonly deletingPostId = signal<string | null>(null);
  readonly likingPostId = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  newContent = '';
  newAudience: PostAudience = 'Public';
  editContent = '';
  editAudience: PostAudience = 'Public';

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
    this.loadFeed();
  }

  ngAfterViewInit(): void {
    this.observeSentinel();
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  private observeSentinel(): void {
    this.observer?.disconnect();
    if (!this.sentinelEl || typeof IntersectionObserver === 'undefined') {
      return;
    }
    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          this.loadMore();
        }
      },
      { rootMargin: '200px' }
    );
    this.observer.observe(this.sentinelEl);
  }

  loadFeed(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.nextCursor.set(null);
    this.hasMore.set(false);

    this.postService.getFeed(this.pageSize).subscribe({
      next: (response) => {
        this.posts.set(this.deduplicatePosts(response.posts));
        this.nextCursor.set(response.nextCursor ?? null);
        this.hasMore.set(Boolean(response.hasMore && response.nextCursor));
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Failed to load news feed.');
      }
    });
  }

  loadMore(): void {
    const cursor = this.nextCursor();
    if (this.loading() || this.loadingMore() || !this.hasMore() || !cursor) {
      return;
    }

    this.loadingMore.set(true);
    this.errorMessage.set(null);

    this.postService.getFeed(this.pageSize, 0, undefined, cursor).subscribe({
      next: (response) => {
        this.posts.update((current) => this.deduplicatePosts([...current, ...response.posts]));
        this.nextCursor.set(response.nextCursor ?? null);
        this.hasMore.set(Boolean(response.hasMore && response.nextCursor));
        this.loadingMore.set(false);
      },
      error: (err) => {
        this.loadingMore.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Failed to load more posts.');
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

  createPost(): void {
    const trimmed = this.newContent.trim();
    if (!trimmed) {
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);

    this.postService.createPost({ content: trimmed, audience: this.newAudience }).subscribe({
      next: (created) => {
        this.posts.update((current) => [created, ...current]);
        this.newContent = '';
        this.newAudience = 'Public';
        this.submitting.set(false);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Failed to publish post.');
      }
    });
  }

  startEdit(post: PostResponse): void {
    this.editingPostId.set(post.id);
    this.editContent = post.content;
    this.editAudience = post.audience ?? 'Public';
    this.errorMessage.set(null);
  }

  cancelEdit(): void {
    this.editingPostId.set(null);
    this.editContent = '';
    this.editAudience = 'Public';
  }

  saveEdit(postId: string): void {
    const trimmed = this.editContent.trim();
    if (!trimmed) {
      return;
    }

    this.savingEdit.set(true);
    this.errorMessage.set(null);

    this.postService.updatePost(postId, { content: trimmed, audience: this.editAudience }).subscribe({
      next: (updated) => {
        this.posts.update((current) =>
          current.map((item) => (item.id === postId ? updated : item))
        );
        this.editingPostId.set(null);
        this.editContent = '';
        this.savingEdit.set(false);
      },
      error: (err) => {
        this.savingEdit.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Failed to update post.');
      }
    });
  }

  deletePost(postId: string): void {
    this.deletingPostId.set(postId);
    this.errorMessage.set(null);

    this.postService.deletePost(postId).subscribe({
      next: () => {
        this.posts.update((current) => current.filter((item) => item.id !== postId));
        this.deletingPostId.set(null);
      },
      error: (err) => {
        this.deletingPostId.set(null);
        this.errorMessage.set(err?.error?.message ?? 'Failed to delete post.');
      }
    });
  }

  toggleLike(post: PostResponse): void {
    if (!this.authService.isAuthenticated()) {
      return;
    }

    this.likingPostId.set(post.id);
    this.errorMessage.set(null);

    const request$ = post.isLikedByCurrentUser
      ? this.postService.unlikePost(post.id)
      : this.postService.likePost(post.id);

    request$.subscribe({
      next: (res) => {
        this.posts.update((current) =>
          current.map((item) =>
            item.id === post.id
              ? { ...item, likeCount: res.likeCount, isLikedByCurrentUser: res.isLikedByCurrentUser }
              : item
          )
        );
        this.likingPostId.set(null);
      },
      error: (err) => {
        this.likingPostId.set(null);
        this.errorMessage.set(err?.error?.message ?? 'Failed to update like.');
      }
    });
  }

  isOwner(post: PostResponse): boolean {
    const currentUser = this.authService.currentUser();
    return currentUser !== null && currentUser.id === post.authorId;
  }

  readonly expandedPostIds = signal<Record<string, boolean>>({});
  readonly commentsByPostId = signal<Record<string, CommentResponse[]>>({});
  readonly loadingCommentsPostId = signal<string | null>(null);
  readonly submittingCommentPostId = signal<string | null>(null);
  readonly commentDrafts = signal<Record<string, string>>({});

  isCommentsExpanded(postId: string): boolean {
    return !!this.expandedPostIds()[postId];
  }

  toggleComments(postId: string): void {
    const nextExpanded = !this.isCommentsExpanded(postId);
    this.expandedPostIds.update((current) => ({ ...current, [postId]: nextExpanded }));
    if (nextExpanded && !this.commentsByPostId()[postId]) {
      this.loadComments(postId);
    }
  }

  loadComments(postId: string): void {
    this.loadingCommentsPostId.set(postId);
    this.postService.getComments(postId).subscribe({
      next: (response) => {
        this.commentsByPostId.update((current) => ({ ...current, [postId]: response.comments }));
        this.loadingCommentsPostId.set(null);
      },
      error: (err) => {
        this.loadingCommentsPostId.set(null);
        this.errorMessage.set(err?.error?.message ?? 'Failed to load comments.');
      }
    });
  }

  updateCommentDraft(postId: string, value: string): void {
    this.commentDrafts.update((current) => ({ ...current, [postId]: value }));
  }

  submitComment(postId: string): void {
    const trimmed = (this.commentDrafts()[postId] ?? '').trim();
    if (!trimmed) {
      return;
    }

    this.submittingCommentPostId.set(postId);
    this.errorMessage.set(null);

    this.postService.createComment(postId, { content: trimmed }).subscribe({
      next: (created) => {
        this.commentsByPostId.update((current) => ({
          ...current,
          [postId]: [...(current[postId] ?? []), created]
        }));
        this.posts.update((current) =>
          current.map((post) =>
            post.id === postId ? { ...post, commentCount: post.commentCount + 1 } : post
          )
        );
        this.commentDrafts.update((current) => ({ ...current, [postId]: '' }));
        this.submittingCommentPostId.set(null);
      },
      error: (err) => {
        this.submittingCommentPostId.set(null);
        this.errorMessage.set(err?.error?.message ?? 'Failed to post comment.');
      }
    });
  }
}
