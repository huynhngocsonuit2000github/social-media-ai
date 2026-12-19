import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { PostAudience, PostResponse } from '../../core/models/post.models';
import { SearchTab, UserSearchItemResponse } from '../../core/models/search.models';
import { SearchService } from '../../core/services/search.service';
import { AvatarComponent } from '../../shared/components/avatar/avatar.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';

@Component({
  selector: 'app-search',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    AvatarComponent,
    EmptyStateComponent,
    SkeletonComponent
  ],
  template: `
    <section class="search-page">
      <header class="search-header">
        <h1>Search</h1>
        <p class="subtitle">Find people and visible posts across the community.</p>
      </header>

      <form class="search-form" (ngSubmit)="submitSearch()" role="search" aria-label="Search users and posts">
        <label for="search-query-input" class="sr-only">Search users and posts</label>
        <input
          id="search-query-input"
          name="q"
          type="search"
          maxlength="100"
          class="search-input"
          [(ngModel)]="queryInput"
          placeholder="Search people by name, username, bio or posts by keyword..."
          autocomplete="off"
        />
        @if (queryInput) {
          <button type="button" class="btn-secondary" (click)="clearSearch()">Clear</button>
        }
        <button type="submit" class="btn-primary">Search</button>
      </form>

      @if (validationError()) {
        <div class="error-banner" role="alert">{{ validationError() }}</div>
      }

      <div class="tabs-bar" role="tablist" aria-label="Search result categories">
        <button
          type="button"
          role="tab"
          id="tab-users"
          class="tab-btn"
          [class.active]="activeTab() === 'users'"
          [attr.aria-selected]="activeTab() === 'users'"
          aria-controls="panel-users"
          (click)="selectTab('users')"
        >
          <span>Users</span>
          @if (activeQuery()) {
            <span class="tab-count">{{ usersTotalCount() }}</span>
          }
        </button>

        <button
          type="button"
          role="tab"
          id="tab-posts"
          class="tab-btn"
          [class.active]="activeTab() === 'posts'"
          [attr.aria-selected]="activeTab() === 'posts'"
          aria-controls="panel-posts"
          (click)="selectTab('posts')"
        >
          <span>Posts</span>
          @if (activeQuery()) {
            <span class="tab-count">{{ postsTotalCount() }}</span>
          }
        </button>
      </div>

      @if (!activeQuery()) {
        <app-empty-state
          title="Start searching"
          message="Enter a keyword above to search for people or visible text posts."
        />
      } @else if (activeTab() === 'users') {
        <section
          id="panel-users"
          role="tabpanel"
          aria-labelledby="tab-users"
          class="results-panel"
        >
          @if (usersError()) {
            <div class="error-banner" role="alert">{{ usersError() }}</div>
          }

          @if (usersLoading()) {
            <app-skeleton variant="notification" [count]="4" />
          } @else if (!usersError() && usersResults().length === 0) {
            <app-empty-state
              title="No matching users"
              [message]="emptyUsersMessage()"
            />
          } @else {
            <ul class="user-list">
              @for (user of usersResults(); track user.id) {
                <li class="result-card user-card">
                  <a class="user-link" [routerLink]="['/users', user.id]">
                    <app-avatar
                      [src]="user.avatarUrl"
                      [name]="user.displayName || user.username"
                      size="md"
                    />
                    <div class="user-meta">
                      <strong class="display-name">{{ user.displayName }}</strong>
                      <span class="handle">&#64;{{ user.username }}</span>
                      @if (user.bio) {
                        <p class="user-bio">{{ user.bio }}</p>
                      }
                    </div>
                  </a>
                  <a class="profile-cta" [routerLink]="['/users', user.id]">View Profile</a>
                </li>
              }
            </ul>

            @if (usersTotalCount() > 0) {
              <nav class="pagination-bar" aria-label="Users pagination">
                <button
                  type="button"
                  class="btn-secondary"
                  [disabled]="usersPage() <= 1 || usersLoading()"
                  (click)="goToPage(usersPage() - 1)"
                >
                  Previous
                </button>
                <span class="page-summary">Page {{ usersPage() }} of {{ usersTotalPages() }} ({{ usersTotalCount() }} {{ usersTotalCount() === 1 ? 'user' : 'users' }})</span>
                <button
                  type="button"
                  class="btn-secondary"
                  [disabled]="!usersHasMore() || usersLoading()"
                  (click)="goToPage(usersPage() + 1)"
                >
                  Next
                </button>
              </nav>
            }
          }
        </section>
      } @else {
        <section
          id="panel-posts"
          role="tabpanel"
          aria-labelledby="tab-posts"
          class="results-panel"
        >
          @if (postsError()) {
            <div class="error-banner" role="alert">{{ postsError() }}</div>
          }

          @if (postsLoading()) {
            <app-skeleton variant="post" [count]="3" />
          } @else if (!postsError() && postsResults().length === 0) {
            <app-empty-state
              title="No matching posts"
              [message]="emptyPostsMessage()"
            />
          } @else {
            <div class="post-list">
              @for (post of postsResults(); track post.id) {
                <article class="result-card post-card">
                  <header class="post-header">
                    <a class="author-link" [routerLink]="['/users', post.authorId]">
                      <strong>{{ post.authorDisplayName }}</strong>
                      <span class="handle">&#64;{{ post.authorUsername }}</span>
                    </a>
                    <div class="post-meta">
                      <time [attr.datetime]="post.createdAtUtc">
                        {{ post.createdAtUtc | date: 'medium' }}
                      </time>
                      @if (post.isEdited) {
                        <span>(edited)</span>
                      }
                      <span class="audience-badge">{{ formatAudience(post.audience) }}</span>
                    </div>
                  </header>
                  <p class="post-content">{{ post.content }}</p>
                  <footer class="post-footer">
                    <span>{{ post.likeCount }} {{ post.likeCount === 1 ? 'like' : 'likes' }}</span>
                    <span>{{ post.commentCount }} {{ post.commentCount === 1 ? 'comment' : 'comments' }}</span>
                  </footer>
                </article>
              }
            </div>

            @if (postsTotalCount() > 0) {
              <nav class="pagination-bar" aria-label="Posts pagination">
                <button
                  type="button"
                  class="btn-secondary"
                  [disabled]="postsPage() <= 1 || postsLoading()"
                  (click)="goToPage(postsPage() - 1)"
                >
                  Previous
                </button>
                <span class="page-summary">Page {{ postsPage() }} of {{ postsTotalPages() }} ({{ postsTotalCount() }} {{ postsTotalCount() === 1 ? 'post' : 'posts' }})</span>
                <button
                  type="button"
                  class="btn-secondary"
                  [disabled]="!postsHasMore() || postsLoading()"
                  (click)="goToPage(postsPage() + 1)"
                >
                  Next
                </button>
              </nav>
            }
          }
        </section>
      }
    </section>
  `,
  styles: [`
    .search-page {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .search-header h1 {
      margin: 0;
      font-size: 1.5rem;
      color: var(--text-primary);
    }
    .subtitle {
      margin: 0.25rem 0 0;
      color: var(--text-secondary);
      font-size: 0.94rem;
    }
    .search-form {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
      background: var(--bg-surface);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      padding: 0.75rem;
      box-shadow: var(--shadow-sm);
    }
    .search-input {
      flex: 1 1 220px;
      min-width: 0;
      padding: 0.55rem 0.75rem;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: var(--bg-page);
      color: var(--text-primary);
    }
    .btn-primary,
    .btn-secondary {
      padding: 0.5rem 0.95rem;
      border-radius: var(--radius-sm);
      font-weight: 600;
      font-size: 0.9rem;
      cursor: pointer;
    }
    .btn-primary {
      background: var(--accent);
      color: var(--accent-text);
      border: 1px solid transparent;
    }
    .btn-secondary {
      background: var(--bg-subtle);
      color: var(--text-primary);
      border: 1px solid var(--border-color);
    }
    .btn-primary:disabled,
    .btn-secondary:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .tabs-bar {
      display: flex;
      gap: 0.5rem;
      border-bottom: 1px solid var(--border-color);
      padding-bottom: 0.5rem;
    }
    .tab-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.5rem 0.95rem;
      border: 1px solid transparent;
      border-radius: var(--radius-full);
      background: transparent;
      color: var(--text-secondary);
      font-weight: 600;
      cursor: pointer;
    }
    .tab-btn:hover {
      background: var(--bg-subtle);
      color: var(--text-primary);
    }
    .tab-btn.active {
      background: var(--accent-soft);
      color: var(--accent);
    }
    .tab-count {
      padding: 0.08rem 0.45rem;
      border-radius: var(--radius-full);
      background: var(--bg-surface);
      border: 1px solid var(--border-color);
      font-size: 0.78rem;
      color: var(--text-secondary);
    }
    .results-panel,
    .post-list {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .user-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .result-card {
      background: var(--bg-surface);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      padding: 1rem;
      box-shadow: var(--shadow-sm);
    }
    .user-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
    .user-link {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      min-width: 0;
      flex: 1 1 200px;
    }
    .user-meta {
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .display-name {
      color: var(--text-primary);
      font-weight: 600;
    }
    .handle {
      color: var(--text-muted);
      font-size: 0.85rem;
    }
    .user-bio {
      margin: 0.35rem 0 0;
      color: var(--text-secondary);
      font-size: 0.9rem;
      word-break: break-word;
    }
    .profile-cta {
      padding: 0.4rem 0.8rem;
      border-radius: var(--radius-sm);
      background: var(--bg-subtle);
      border: 1px solid var(--border-color);
      color: var(--text-primary);
      font-size: 0.85rem;
      font-weight: 600;
      white-space: nowrap;
    }
    .profile-cta:hover {
      background: var(--bg-hover);
    }
    .post-header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .author-link {
      display: inline-flex;
      align-items: baseline;
      gap: 0.4rem;
      color: var(--text-primary);
    }
    .post-meta {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      flex-wrap: wrap;
      font-size: 0.82rem;
      color: var(--text-muted);
    }
    .audience-badge {
      padding: 0.1rem 0.45rem;
      border-radius: var(--radius-full);
      background: var(--bg-subtle);
      color: var(--text-secondary);
      font-size: 0.75rem;
      font-weight: 600;
    }
    .post-content {
      margin: 0.7rem 0 0;
      white-space: pre-wrap;
      word-break: break-word;
      color: var(--text-primary);
    }
    .post-footer {
      display: flex;
      gap: 1rem;
      margin-top: 0.7rem;
      font-size: 0.84rem;
      color: var(--text-muted);
    }
    .pagination-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      flex-wrap: wrap;
      padding-top: 0.25rem;
    }
    .page-summary {
      font-size: 0.88rem;
      color: var(--text-secondary);
    }
    .error-banner {
      background: var(--err-bg);
      color: var(--err-text);
      padding: 0.75rem 1rem;
      border-radius: var(--radius-sm);
      font-size: 0.9rem;
    }
  `]
})
export class SearchComponent implements OnInit, OnDestroy {
  private readonly searchService = inject(SearchService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly pageSize = 10;
  readonly maxQueryLength = 100;

  queryInput = '';

  readonly activeTab = signal<SearchTab>('users');
  readonly activeQuery = signal<string>('');
  readonly validationError = signal<string | null>(null);

  readonly usersResults = signal<UserSearchItemResponse[]>([]);
  readonly usersTotalCount = signal<number>(0);
  readonly usersPage = signal<number>(1);
  readonly usersHasMore = signal<boolean>(false);
  readonly usersLoading = signal<boolean>(false);
  readonly usersError = signal<string | null>(null);

  readonly postsResults = signal<PostResponse[]>([]);
  readonly postsTotalCount = signal<number>(0);
  readonly postsPage = signal<number>(1);
  readonly postsHasMore = signal<boolean>(false);
  readonly postsLoading = signal<boolean>(false);
  readonly postsError = signal<string | null>(null);

  readonly usersTotalPages = computed(() =>
    Math.max(1, Math.ceil(this.usersTotalCount() / this.pageSize))
  );

  readonly postsTotalPages = computed(() =>
    Math.max(1, Math.ceil(this.postsTotalCount() / this.pageSize))
  );

  readonly emptyUsersMessage = computed(
    () => `No users matched "${this.activeQuery()}". Try another name or username.`
  );

  readonly emptyPostsMessage = computed(
    () => `No visible posts matched "${this.activeQuery()}". Try another keyword.`
  );

  private routeSub?: Subscription;
  private usersSub?: Subscription;
  private postsSub?: Subscription;
  private lastSearchedQuery = '';

  ngOnInit(): void {
    this.routeSub = this.route.queryParamMap.subscribe((params) => {
      const q = (params.get('q') ?? '').trim();
      const rawTab = params.get('tab');
      const tab: SearchTab = rawTab === 'posts' ? 'posts' : 'users';
      const parsedPage = Number.parseInt(params.get('page') ?? '1', 10);
      const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

      this.queryInput = q;
      this.activeTab.set(tab);
      this.validationError.set(null);

      if (!q) {
        this.resetResults();
        return;
      }

      if (q.length > this.maxQueryLength) {
        this.resetResults();
        this.validationError.set(`Search query must be ${this.maxQueryLength} characters or fewer.`);
        return;
      }

      const queryChanged = q !== this.lastSearchedQuery;
      this.activeQuery.set(q);
      this.lastSearchedQuery = q;

      if (queryChanged) {
        const nextUsersPage = tab === 'users' ? page : 1;
        const nextPostsPage = tab === 'posts' ? page : 1;
        this.fetchUsers(q, nextUsersPage);
        this.fetchPosts(q, nextPostsPage);
      } else if (tab === 'users') {
        if (this.usersPage() !== page) {
          this.fetchUsers(q, page);
        }
      } else if (this.postsPage() !== page) {
        this.fetchPosts(q, page);
      }
    });
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
    this.usersSub?.unsubscribe();
    this.postsSub?.unsubscribe();
  }

  submitSearch(): void {
    const trimmed = this.queryInput.trim();
    this.validationError.set(null);

    if (!trimmed) {
      this.clearSearch();
      return;
    }

    if (trimmed.length > this.maxQueryLength) {
      this.validationError.set(`Search query must be ${this.maxQueryLength} characters or fewer.`);
      return;
    }

    void this.router.navigate(['/search'], {
      queryParams: { q: trimmed, tab: this.activeTab(), page: 1 }
    });
  }

  clearSearch(): void {
    this.queryInput = '';
    this.validationError.set(null);
    void this.router.navigate(['/search'], {
      queryParams: { tab: this.activeTab() }
    });
  }

  selectTab(tab: SearchTab): void {
    if (tab === this.activeTab()) {
      return;
    }

    const q = this.activeQuery();
    if (!q) {
      this.activeTab.set(tab);
      void this.router.navigate(['/search'], { queryParams: { tab } });
      return;
    }

    const targetPage = tab === 'users' ? this.usersPage() : this.postsPage();
    void this.router.navigate(['/search'], {
      queryParams: { q, tab, page: targetPage }
    });
  }

  goToPage(nextPage: number): void {
    const q = this.activeQuery();
    if (!q || nextPage < 1) {
      return;
    }

    const maxPage = this.activeTab() === 'users' ? this.usersTotalPages() : this.postsTotalPages();
    if (nextPage > maxPage) {
      return;
    }

    void this.router.navigate(['/search'], {
      queryParams: { q, tab: this.activeTab(), page: nextPage }
    });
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

  private resetResults(): void {
    this.usersSub?.unsubscribe();
    this.postsSub?.unsubscribe();
    this.lastSearchedQuery = '';
    this.activeQuery.set('');
    this.usersResults.set([]);
    this.usersTotalCount.set(0);
    this.usersPage.set(1);
    this.usersHasMore.set(false);
    this.usersLoading.set(false);
    this.usersError.set(null);
    this.postsResults.set([]);
    this.postsTotalCount.set(0);
    this.postsPage.set(1);
    this.postsHasMore.set(false);
    this.postsLoading.set(false);
    this.postsError.set(null);
  }

  private fetchUsers(query: string, page: number): void {
    this.usersSub?.unsubscribe();
    this.usersLoading.set(true);
    this.usersError.set(null);
    this.usersPage.set(page);

    this.usersSub = this.searchService.searchUsers(query, page, this.pageSize).subscribe({
      next: (res) => {
        this.usersResults.set(res.users);
        this.usersTotalCount.set(res.totalCount);
        this.usersPage.set(res.page);
        this.usersHasMore.set(res.hasMore);
        this.usersLoading.set(false);
      },
      error: (err) => {
        this.usersResults.set([]);
        this.usersTotalCount.set(0);
        this.usersHasMore.set(false);
        this.usersLoading.set(false);
        this.usersError.set(err?.error?.message ?? 'Failed to search users.');
      }
    });
  }

  private fetchPosts(query: string, page: number): void {
    this.postsSub?.unsubscribe();
    this.postsLoading.set(true);
    this.postsError.set(null);
    this.postsPage.set(page);

    this.postsSub = this.searchService.searchPosts(query, page, this.pageSize).subscribe({
      next: (res) => {
        this.postsResults.set(res.posts);
        this.postsTotalCount.set(res.totalCount);
        this.postsPage.set(res.page);
        this.postsHasMore.set(res.hasMore);
        this.postsLoading.set(false);
      },
      error: (err) => {
        this.postsResults.set([]);
        this.postsTotalCount.set(0);
        this.postsHasMore.set(false);
        this.postsLoading.set(false);
        this.postsError.set(err?.error?.message ?? 'Failed to search posts.');
      }
    });
  }
}
