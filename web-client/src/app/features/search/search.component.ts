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
    <section class="social-page search-page">
      <header class="social-page-header search-header">
        <div>
          <h1>Search</h1>
          <p class="social-subtitle">Find people and visible posts across the community.</p>
        </div>
      </header>

      <form class="social-card search-form" (ngSubmit)="submitSearch()" role="search" aria-label="Search users and posts">
        <label for="search-query-input" class="sr-only">Search users and posts</label>
        <div class="search-field">
          <svg class="search-field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" stroke-linecap="round" />
          </svg>
          <input
            id="search-query-input"
            name="q"
            type="search"
            maxlength="100"
            class="social-input search-input"
            [(ngModel)]="queryInput"
            placeholder="Search people by name, username, bio or posts by keyword..."
            autocomplete="off"
          />
        </div>
        <div class="search-form-actions">
          @if (queryInput) {
            <button type="button" class="social-btn social-btn-secondary" (click)="clearSearch()">Clear</button>
          }
          <button type="submit" class="social-btn social-btn-primary">Search</button>
        </div>
      </form>

      @if (validationError()) {
        <div class="social-banner social-banner-error" role="alert">{{ validationError() }}</div>
      }

      <div class="social-card tabs-bar" role="tablist" aria-label="Search result categories">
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
            <span class="social-badge" [class.social-badge-accent]="activeTab() === 'users'">{{ usersTotalCount() }}</span>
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
            <span class="social-badge" [class.social-badge-accent]="activeTab() === 'posts'">{{ postsTotalCount() }}</span>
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
            <div class="social-banner social-banner-error" role="alert">{{ usersError() }}</div>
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
                <li class="social-card result-card user-card">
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
                  <a class="social-btn social-btn-secondary social-btn-sm" [routerLink]="['/users', user.id]">
                    View Profile
                  </a>
                </li>
              }
            </ul>

            @if (usersTotalCount() > 0) {
              <nav class="pagination-bar" aria-label="Users pagination">
                <button
                  type="button"
                  class="social-btn social-btn-secondary social-btn-sm"
                  [disabled]="usersPage() <= 1 || usersLoading()"
                  (click)="goToPage(usersPage() - 1)"
                >
                  Previous
                </button>
                <span class="page-summary">Page {{ usersPage() }} of {{ usersTotalPages() }} ({{ usersTotalCount() }} {{ usersTotalCount() === 1 ? 'user' : 'users' }})</span>
                <button
                  type="button"
                  class="social-btn social-btn-secondary social-btn-sm"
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
            <div class="social-banner social-banner-error" role="alert">{{ postsError() }}</div>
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
                <article class="social-card result-card post-card">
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
                            <span>&middot; (edited)</span>
                          }
                          <span class="social-badge audience-badge">{{ formatAudience(post.audience) }}</span>
                        </div>
                      </div>
                    </div>
                  </header>
                  <p class="post-body-text post-content">{{ post.content }}</p>
                  <footer class="post-stats-row">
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
                  class="social-btn social-btn-secondary social-btn-sm"
                  [disabled]="postsPage() <= 1 || postsLoading()"
                  (click)="goToPage(postsPage() - 1)"
                >
                  Previous
                </button>
                <span class="page-summary">Page {{ postsPage() }} of {{ postsTotalPages() }} ({{ postsTotalCount() }} {{ postsTotalCount() === 1 ? 'post' : 'posts' }})</span>
                <button
                  type="button"
                  class="social-btn social-btn-secondary social-btn-sm"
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
    .search-form { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; padding: 0.8rem 1rem; transition: border-color 0.15s ease; }
    .search-form:focus-within { border-color: var(--accent); }
    .search-field { position: relative; flex: 1 1 220px; min-width: 0; }
    .search-field-icon { position: absolute; left: 0.85rem; top: 50%; transform: translateY(-50%); width: 17px; height: 17px; color: var(--text-muted); pointer-events: none; }
    .search-input { padding-left: 2.35rem; border-radius: var(--radius-full); }
    .search-form-actions { display: flex; align-items: center; gap: 0.45rem; }
    .tabs-bar { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 0.35rem; gap: 0.35rem; }
    .tab-btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.45rem; padding: 0.55rem 0.75rem; border: none; border-radius: var(--radius-sm); background: transparent; color: var(--text-secondary); font-weight: 600; cursor: pointer; transition: background-color 0.15s ease, color 0.15s ease; }
    .tab-btn:hover { background: var(--bg-hover-soft); color: var(--text-primary); }
    .tab-btn.active { background: var(--accent-soft); color: var(--accent); }
    .results-panel, .post-list { display: flex; flex-direction: column; gap: 0.8rem; }
    .user-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.75rem; }
    .result-card { padding: 1rem 1.1rem; }
    .user-card { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; }
    .user-link { display: flex; align-items: flex-start; gap: 0.75rem; min-width: 0; flex: 1 1 200px; }
    .user-link:hover .display-name { text-decoration: underline; }
    .user-meta { min-width: 0; display: flex; flex-direction: column; }
    .display-name { color: var(--text-primary); font-weight: 700; overflow-wrap: anywhere; }
    .handle { color: var(--text-muted); font-size: 0.85rem; }
    .user-bio { margin: 0.3rem 0 0; color: var(--text-secondary); font-size: 0.9rem; overflow-wrap: anywhere; }
    .pagination-bar { display: flex; align-items: center; justify-content: space-between; gap: 0.65rem; flex-wrap: wrap; padding-top: 0.25rem; }
    .page-summary { font-size: 0.86rem; color: var(--text-secondary); }
    @media (max-width: 479px) { .result-card, .search-form { padding: 0.85rem; } }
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
