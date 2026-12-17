import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PostResponse } from '../../core/models/post.models';
import { AuthService } from '../../core/services/auth.service';
import { PostService } from '../../core/services/post.service';

@Component({
  selector: 'app-feed',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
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
            <span class="char-count">{{ newContent.trim().length }} / 2000</span>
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
        <p class="empty-state">Loading posts...</p>
      } @else if (!errorMessage() && posts().length === 0) {
        <p class="empty-state">No posts yet. Be the first to share something!</p>
      }

      <div class="post-list">
        @for (post of posts(); track post.id) {
          <article class="post-card">
            <header class="post-header">
              <div>
                <strong>{{ post.authorDisplayName }}</strong>
                <span class="username">@{{ post.authorUsername }}</span>
              </div>
              <time class="timestamp" [attr.datetime]="post.createdAtUtc">
                {{ post.createdAtUtc | date: 'medium' }}
                @if (post.isEdited) {
                  <span>(edited)</span>
                }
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
          </article>
        }
      </div>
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
export class FeedComponent implements OnInit {
  private readonly postService = inject(PostService);
  readonly authService = inject(AuthService);

  readonly posts = signal<PostResponse[]>([]);
  readonly loading = signal(false);
  readonly submitting = signal(false);
  readonly savingEdit = signal(false);
  readonly editingPostId = signal<string | null>(null);
  readonly deletingPostId = signal<string | null>(null);
  readonly likingPostId = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  newContent = '';
  editContent = '';

  ngOnInit(): void {
    this.loadFeed();
  }

  loadFeed(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.postService.getFeed().subscribe({
      next: (response) => {
        this.posts.set(response.posts);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Failed to load news feed.');
      }
    });
  }

  createPost(): void {
    const trimmed = this.newContent.trim();
    if (!trimmed) {
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);

    this.postService.createPost({ content: trimmed }).subscribe({
      next: (created) => {
        this.posts.update((current) => [created, ...current]);
        this.newContent = '';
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
    this.errorMessage.set(null);
  }

  cancelEdit(): void {
    this.editingPostId.set(null);
    this.editContent = '';
  }

  saveEdit(postId: string): void {
    const trimmed = this.editContent.trim();
    if (!trimmed) {
      return;
    }

    this.savingEdit.set(true);
    this.errorMessage.set(null);

    this.postService.updatePost(postId, { content: trimmed }).subscribe({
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
}
