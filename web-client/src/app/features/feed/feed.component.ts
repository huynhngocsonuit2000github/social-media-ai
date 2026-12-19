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
    <section class="feed-container">
      <header class="feed-header">
        <div>
          <h1>News Feed</h1>
          <p class="subtitle">Latest posts from the community</p>
        </div>
        <button type="button" class="btn-secondary" (click)="loadFeed()" [disabled]="loading()">
          {{ loading() ? 'Refreshing...' : 'Refresh' }}
        </button>
      </header>

      @if (authService.isAuthenticated()) {
        <form class="composer-card" (ngSubmit)="createPost()">
          <label for="new-post-content" class="sr-only">Share a post</label>
          <textarea
            id="new-post-content"
            name="newPostContent"
            rows="3"
            maxlength="2000"
            [(ngModel)]="newContent"
            placeholder="What's on your mind?"
            [disabled]="submitting()"
          ></textarea>
          <div class="composer-footer">
            <div class="composer-controls">
              <label for="new-post-audience" class="sr-only">Post audience</label>
              <select
                id="new-post-audience"
                name="newPostAudience"
                class="audience-select"
                [(ngModel)]="newAudience"
                [disabled]="submitting()"
              >
                <option value="Public">Public</option>
                <option value="Friends">Friends</option>
                <option value="OnlyMe">Only Me</option>
              </select>
              <span class="char-count">{{ newContent.trim().length }} / 2000</span>
            </div>
            <button type="submit" class="btn-primary" [disabled]="submitting() || !newContent.trim()">
              {{ submitting() ? 'Posting...' : 'Post' }}
            </button>
          </div>
        </form>
      } @else {
        <div class="info-banner">
          <a routerLink="/login">Sign in</a> or <a routerLink="/register">create an account</a> to publish, edit, or delete posts.
        </div>
      }

      @if (errorMessage()) {
        <div class="error-banner" role="alert">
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
          <article class="post-card">
            <header class="post-header">
              <div class="post-author">
                <app-avatar [name]="post.authorDisplayName || post.authorUsername" size="md" />
                <div>
                  <strong>{{ post.authorDisplayName }}</strong>
                  <span class="username">@{{ post.authorUsername }}</span>
                </div>
              </div>
              <time class="timestamp" [attr.datetime]="post.createdAtUtc">
                {{ post.createdAtUtc | date: 'medium' }}
                @if (post.isEdited) {
                  <span>(edited)</span>
                }
                <span class="audience-badge" [attr.data-audience]="post.audience">{{ formatAudience(post.audience) }}</span>
              </time>
            </header>

            @if (editingPostId() === post.id) {
              <div class="edit-box">
                <textarea
                  rows="3"
                  maxlength="2000"
                  [(ngModel)]="editContent"
                  [ngModelOptions]="{ standalone: true }"
                  [disabled]="savingEdit()"
                ></textarea>
                <div class="edit-actions">
                  <select
                    class="audience-select"
                    [(ngModel)]="editAudience"
                    [ngModelOptions]="{ standalone: true }"
                    [disabled]="savingEdit()"
                    aria-label="Edit post audience"
                  >
                    <option value="Public">Public</option>
                    <option value="Friends">Friends</option>
                    <option value="OnlyMe">Only Me</option>
                  </select>
                  <button
                    type="button"
                    class="btn-primary"
                    (click)="saveEdit(post.id)"
                    [disabled]="savingEdit() || !editContent.trim()"
                  >
                    {{ savingEdit() ? 'Saving...' : 'Save' }}
                  </button>
                  <button type="button" class="btn-secondary" (click)="cancelEdit()" [disabled]="savingEdit()">
                    Cancel
                  </button>
                </div>
              </div>
            } @else {
              <p class="post-content">{{ post.content }}</p>
            }

            <footer class="post-actions">
              <button
                type="button"
                class="btn-like"
                [class.liked]="post.isLikedByCurrentUser"
                (click)="toggleLike(post)"
                [disabled]="!authService.isAuthenticated() || likingPostId() === post.id"
                [attr.aria-pressed]="post.isLikedByCurrentUser"
              >
                {{ post.isLikedByCurrentUser ? 'Unlike' : 'Like' }} ({{ post.likeCount }})
              </button>
              <button type="button" class="btn-link" (click)="toggleComments(post.id)">
                {{ isCommentsExpanded(post.id) ? 'Hide comments' : 'Comments' }} ({{ post.commentCount }})
              </button>
              @if (isOwner(post) && editingPostId() !== post.id) {
                <button type="button" class="btn-link" (click)="startEdit(post)">Edit</button>
                <button
                  type="button"
                  class="btn-link danger"
                  (click)="deletePost(post.id)"
                  [disabled]="deletingPostId() === post.id"
                >
                  {{ deletingPostId() === post.id ? 'Deleting...' : 'Delete' }}
                </button>
              }
            </footer>
            @if (isCommentsExpanded(post.id)) {
              <section class="comments-section" aria-label="Comments">
                @if (loadingCommentsPostId() === post.id) {
                  <p class="comments-empty">Loading comments...</p>
                } @else if ((commentsByPostId()[post.id] ?? []).length === 0) {
                  <p class="comments-empty">No comments yet.</p>
                } @else {
                  <ul class="comment-list">
                    @for (comment of commentsByPostId()[post.id] ?? []; track comment.id) {
                      <li class="comment-item">
                        <div class="comment-meta">
                          <strong>{{ comment.authorDisplayName }}</strong>
                          <span class="username">@{{ comment.authorUsername }}</span>
                          <time class="timestamp" [attr.datetime]="comment.createdAtUtc">
                            {{ comment.createdAtUtc | date: 'short' }}
                          </time>
                        </div>
                        <p class="comment-content">{{ comment.content }}</p>
                      </li>
                    }
                  </ul>
                }

                @if (authService.isAuthenticated()) {
                  <form class="comment-form" (ngSubmit)="submitComment(post.id)">
                    <input
                      type="text"
                      maxlength="1000"
                      [ngModel]="commentDrafts()[post.id] ?? ''"
                      (ngModelChange)="updateCommentDraft(post.id, $event)"
                      [ngModelOptions]="{ standalone: true }"
                      placeholder="Write a comment..."
                      [disabled]="submittingCommentPostId() === post.id"
                    />
                    <button
                      type="submit"
                      class="btn-secondary"
                      [disabled]="submittingCommentPostId() === post.id || !(commentDrafts()[post.id] ?? '').trim()"
                    >
                      {{ submittingCommentPostId() === post.id ? 'Sending...' : 'Comment' }}
                    </button>
                  </form>
                }
                @if (hasMore()) {
        <div #scrollSentinel class="feed-pagination">
          @if (loadingMore()) {
            <app-skeleton variant="post" [count]="1" />
          } @else {
            <button type="button" class="btn-secondary" (click)="loadMore()">
              Load more posts
            </button>
          }
        </div>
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
            <button type="button" class="btn-secondary" (click)="loadMore()">
              Load more posts
            </button>
          }
        </div>
      }
    </section>
  `,
  styles: [`
    .feed-container {
      max-width: 720px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .feed-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
    }
    .feed-header h1 {
      margin: 0;
    }
    .subtitle {
      margin: 0.25rem 0 0;
      color: #64748b;
    }
    .composer-card, .post-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 1rem;
    }
    .comments-section {
      margin-top: 0.75rem;
      padding-top: 0.75rem;
      border-top: 1px solid #e2e8f0;
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
    }
    .comment-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .comment-item {
      background: #f8fafc;
      border-radius: 8px;
      padding: 0.5rem 0.75rem;
    }
    .comment-meta {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      font-size: 0.85rem;
    }
    .comment-content {
      margin: 0.25rem 0 0;
      font-size: 0.92rem;
      white-space: pre-wrap;
    }
    .comments-empty {
      margin: 0;
      color: #64748b;
      font-size: 0.9rem;
    }
    .comment-form {
      display: flex;
      gap: 0.5rem;
    }
    .comment-form input {
      flex: 1;
      padding: 0.45rem 0.65rem;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      font: inherit;
    }
    .composer-card textarea, .edit-box textarea {
      width: 100%;
      box-sizing: border-box;
      padding: 0.75rem;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font: inherit;
      resize: vertical;
    }
    .composer-footer, .edit-actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 0.75rem;
      gap: 0.5rem;
    }
    .composer-controls {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .audience-select {
      padding: 0.35rem 0.6rem;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      font: inherit;
      font-size: 0.85rem;
      background: #ffffff;
    }
    .audience-badge {
      display: inline-block;
      margin-left: 0.5rem;
      padding: 0.1rem 0.45rem;
      border-radius: 9999px;
      background: #f1f5f9;
      color: #475569;
      font-size: 0.75rem;
      font-weight: 500;
    }
    .char-count {
      font-size: 0.85rem;
      color: #64748b;
    }
    .post-list {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .post-header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .post-author {
      display: flex;
      align-items: center;
      gap: 0.65rem;
    }
    .feed-pagination {
      display: flex;
      justify-content: center;
      padding: 0.5rem 0 1rem;
    }
    .username, .timestamp {
      color: #64748b;
      font-size: 0.85rem;
      margin-left: 0.35rem;
    }
    .post-content {
      margin: 0.75rem 0 0;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .post-actions {
      display: flex;
      gap: 1rem;
      margin-top: 0.75rem;
    }
    .btn-primary {
      background: #2563eb;
      color: #ffffff;
      border: none;
      border-radius: 6px;
      padding: 0.5rem 1rem;
      cursor: pointer;
    }
    .btn-secondary {
      background: #f1f5f9;
      color: #0f172a;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 0.5rem 0.9rem;
      cursor: pointer;
    }
    .btn-link {
      background: none;
      border: none;
      color: #2563eb;
      padding: 0;
      cursor: pointer;
      font-size: 0.9rem;
    }
    .btn-link.danger {
      color: #dc2626;
    }
    .error-banner {
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #991b1b;
      padding: 0.75rem 1rem;
      border-radius: 8px;
    }
    .info-banner {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      padding: 0.75rem 1rem;
      border-radius: 8px;
    }
    .empty-state {
      color: #64748b;
      text-align: center;
      padding: 1.5rem 0;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
    }
    .btn-like {
      background: #f1f5f9;
      color: #334155;
      border: 1px solid #cbd5e1;
      border-radius: 9999px;
      padding: 0.25rem 0.75rem;
      font-size: 0.875rem;
      cursor: pointer;
    }
    .btn-like.liked {
      background: #dbeafe;
      color: #1d4ed8;
      border-color: #93c5fd;
      font-weight: 600;
    }
    .btn-like:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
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
