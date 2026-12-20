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
    <div class="heading">
      <h1>Your feed</h1>
    </div>

    @if (errorMessage()) {
      <div class="error-banner" role="alert">
        <span>{{ errorMessage() }}</span>
        <button type="button" class="secondary" (click)="loadFeed()">Retry</button>
      </div>
    }

    @if (authService.isAuthenticated()) {
      <form class="card composer composer-card" (ngSubmit)="createPost()">
        <div class="row composer-row">
          <app-avatar
            [src]="authService.currentUser()?.avatarUrl"
            [name]="authService.currentUser()?.displayName || authService.currentUser()?.username || 'You'"
            size="md"
          />
          <textarea
            class="grow"
            name="newContent"
            [(ngModel)]="newContent"
            [attr.rows]="composerExpanded() || newContent.length > 0 ? 4 : 2"
            maxlength="2000"
            aria-label="Write a post"
            placeholder="Share something with your friends"
            (focus)="composerExpanded.set(true)"
          ></textarea>
        </div>

        <div class="line"></div>

        <div class="row spread composer-footer">
          <div class="row">
            <select name="newAudience" [(ngModel)]="newAudience" aria-label="Audience">
              <option value="Public">Public</option>
              <option value="Friends">Friends</option>
              <option value="OnlyMe">Only me</option>
            </select>
            @if (composerExpanded() || newContent.length > 0) {
              <span class="small">{{ newContent.length }} / 2000</span>
            }
          </div>
          <button type="submit" class="primary" [disabled]="submitting() || !newContent.trim()">
            {{ submitting() ? 'Posting...' : 'Post' }}
          </button>
        </div>
      </form>
    } @else {
      <section class="card guest-banner">
        <div class="row spread">
          <p class="small" style="margin: 0">
            <a routerLink="/login" class="accent-link">Sign in</a>
            or
            <a routerLink="/register" class="accent-link">create an account</a>
            to share updates, connect with friends, and comment.
          </p>
        </div>
      </section>
    }

    @if (loading()) {
      <app-skeleton variant="post" [count]="2" />
    } @else if (posts().length === 0) {
      <app-empty-state
        title="No posts yet"
        message="There are no visible posts right now. Share the first update with the community."
      />
    } @else {
      @for (post of posts(); track post.id) {
        <article class="card post post-card">
          <div class="row">
            <a [routerLink]="['/users', post.authorId]" aria-label="View author profile">
              <app-avatar [name]="post.authorDisplayName || post.authorUsername" size="md" />
            </a>
            <div class="grow">
              <div class="name">
                <a [routerLink]="['/users', post.authorId]">{{ post.authorDisplayName || post.authorUsername }}</a>
              </div>
              <div class="small">
                <time [attr.datetime]="post.createdAtUtc">{{ post.createdAtUtc | date: 'mediumDate' }}</time>
                ·
                <span class="audience-badge">{{ formatAudience(post.audience) }}</span>
                @if (post.isEdited) {
                  <span> · Edited</span>
                }
              </div>
            </div>

            @if (isOwner(post)) {
              <button
                type="button"
                class="icon-btn"
                (click)="toggleOwnerMenu(post.id)"
                [attr.aria-expanded]="ownerMenuPostId() === post.id"
                [attr.aria-controls]="ownerMenuPostId() === post.id && editingPostId() !== post.id ? 'owner-menu-' + post.id : null"
                aria-label="Post options"
                title="Post options"
              >
                <span aria-hidden="true">···</span>
              </button>
            } @else {
              <a
                class="icon-btn"
                aria-label="View author profile"
                title="View author profile"
                [routerLink]="['/users', post.authorId]"
              >
                <span aria-hidden="true">···</span>
              </a>
            }
          </div>

          @if (isOwner(post) && ownerMenuPostId() === post.id && editingPostId() !== post.id) {
            <div class="row owner-menu" [id]="'owner-menu-' + post.id">
              <button type="button" class="secondary" (click)="startEdit(post)">Edit</button>
              <button
                type="button"
                class="secondary"
                [disabled]="deletingPostId() === post.id"
                (click)="deletePost(post.id)"
              >
                {{ deletingPostId() === post.id ? 'Deleting...' : 'Delete' }}
              </button>
            </div>
          }

          @if (editingPostId() === post.id) {
            <div class="edit-box composer">
              <textarea
                name="editContent-{{ post.id }}"
                [(ngModel)]="editContent"
                rows="3"
                maxlength="2000"
                aria-label="Edit post text"
              ></textarea>
              <div class="line"></div>
              <div class="row spread" style="flex-wrap: wrap">
                <select name="editAudience-{{ post.id }}" [(ngModel)]="editAudience" aria-label="Edit audience">
                  <option value="Public">Public</option>
                  <option value="Friends">Friends</option>
                  <option value="OnlyMe">Only me</option>
                </select>
                <div class="row">
                  <button type="button" class="secondary" (click)="cancelEdit()" [disabled]="savingEdit()">
                    Cancel
                  </button>
                  <button
                    type="button"
                    class="primary"
                    (click)="saveEdit(post.id)"
                    [disabled]="savingEdit() || !editContent.trim()"
                  >
                    {{ savingEdit() ? 'Saving...' : 'Save' }}
                  </button>
                </div>
              </div>
            </div>
          } @else {
            <p class="post-content">{{ post.content }}</p>
          }

          <div class="stats">
            <span><span aria-hidden="true">♡ </span>{{ post.likeCount }} {{ post.likeCount === 1 ? 'like' : 'likes' }}</span>
            <span>{{ post.commentCount }} {{ post.commentCount === 1 ? 'comment' : 'comments' }}</span>
          </div>

          <div class="actions">
            <button
              type="button"
              class="btn-like"
              [class.liked]="post.isLikedByCurrentUser"
              [attr.aria-pressed]="post.isLikedByCurrentUser"
              [disabled]="!authService.isAuthenticated() || likingPostId() === post.id"
              (click)="toggleLike(post)"
            >
              <span aria-hidden="true">♡</span> {{ post.isLikedByCurrentUser ? 'Liked' : 'Like' }}
            </button>
            <button
              type="button"
              class="btn-comment"
              [class.liked]="isCommentsExpanded(post.id)"
              [attr.aria-expanded]="isCommentsExpanded(post.id)"
              [attr.aria-controls]="isCommentsExpanded(post.id) ? 'comments-' + post.id : null"
              (click)="toggleComments(post.id)"
            >
              <span aria-hidden="true">▤</span> Comment
            </button>
          </div>

          @if (isCommentsExpanded(post.id)) {
            <div class="comments-section" [id]="'comments-' + post.id">
              <div class="line"></div>

              @if (loadingCommentsPostId() === post.id) {
                <p class="small">Loading comments...</p>
              } @else {
                @if (postComments(post.id).length === 0) {
                  <p class="small">No comments yet. Be the first to reply.</p>
                } @else {
                  <div class="comment-list">
                    @for (comment of postComments(post.id); track comment.id) {
                      <div class="row comment-item">
                        <app-avatar [name]="comment.authorDisplayName || comment.authorUsername" size="sm" />
                        <div class="comment">
                          <div class="row spread">
                            <strong class="name">{{ comment.authorDisplayName || comment.authorUsername }}</strong>
                            <span class="small">{{ comment.createdAtUtc | date: 'short' }}</span>
                          </div>
                          <div>{{ comment.content }}</div>
                        </div>
                      </div>
                    }
                  </div>
                }
              }

              @if (authService.isAuthenticated()) {
                <form class="row comment-form" (ngSubmit)="submitComment(post.id)">
                  <input
                    class="query grow"
                    type="text"
                    name="commentDraft-{{ post.id }}"
                    [ngModel]="commentDraft(post.id)"
                    (ngModelChange)="updateCommentDraft(post.id, $event)"
                    placeholder="Write a comment..."
                    aria-label="Write a comment"
                    maxlength="1000"
                  />
                  <button
                    type="submit"
                    class="primary"
                    [disabled]="submittingCommentPostId() === post.id || !commentDraft(post.id).trim()"
                  >
                    {{ submittingCommentPostId() === post.id ? 'Sending...' : 'Reply' }}
                  </button>
                </form>
              }
            </div>
          }
        </article>
      }

      @if (hasMore()) {
        <div #scrollSentinel class="pagination-row">
          @if (loadingMore()) {
            <app-skeleton variant="post" [count]="1" />
          } @else {
            <button type="button" class="secondary" (click)="loadMore()">
              Load more posts
            </button>
          }
        </div>
      }
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .composer-row { align-items: flex-start; }
    .composer-footer { flex-wrap: wrap; }
    .owner-menu { margin-top: 12px; justify-content: flex-end; }
    .edit-box { margin-top: 14px; }
    .comments-section { margin-top: 6px; }
    .comment-list { display: flex; flex-direction: column; gap: 10px; margin-bottom: 12px; }
    .comment-item { align-items: flex-start; }
    .comment-form { margin-top: 8px; }
    .pagination-row { display: flex; justify-content: center; padding: 8px 0 16px; }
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
  readonly ownerMenuPostId = signal<string | null>(null);
  readonly deletingPostId = signal<string | null>(null);
  readonly likingPostId = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly composerExpanded = signal(false);

  readonly expandedPostIds = signal<Record<string, boolean>>({});
  readonly commentsByPostId = signal<Record<string, CommentResponse[]>>({});
  readonly loadingCommentsPostId = signal<string | null>(null);
  readonly submittingCommentPostId = signal<string | null>(null);
  readonly commentDrafts = signal<Record<string, string>>({});

  private readonly _newContent = signal('');
  get newContent(): string {
    return this._newContent();
  }
  set newContent(value: string) {
    this._newContent.set(value);
  }
  newAudience: PostAudience = 'Public';
  editContent = '';
  editAudience: PostAudience = 'Public';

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
    this.loadFeed();
  }

  ngAfterViewInit(): void {
    this.observeSentinel();
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  toggleOwnerMenu(postId: string): void {
    this.ownerMenuPostId.update((cur) => (cur === postId ? null : postId));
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
        this.posts.update((current) => this.deduplicatePosts([created, ...current]));
        this.newContent = '';
        this.newAudience = 'Public';
        this.composerExpanded.set(false);
        this.submitting.set(false);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Failed to publish post.');
      }
    });
  }

  startEdit(post: PostResponse): void {
    this.ownerMenuPostId.set(null);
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
    this.ownerMenuPostId.set(null);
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

  isCommentsExpanded(postId: string): boolean {
    return !!this.expandedPostIds()[postId];
  }

  postComments(postId: string): CommentResponse[] {
    return this.commentsByPostId()[postId] ?? [];
  }

  commentDraft(postId: string): string {
    return this.commentDrafts()[postId] ?? '';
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
