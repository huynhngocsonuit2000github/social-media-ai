import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { PostAudience, PostResponse } from '../../core/models/post.models';
import { UserSearchItemResponse } from '../../core/models/search.models';
import { SearchService } from '../../core/services/search.service';
import { AvatarComponent } from '../../shared/components/avatar/avatar.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';

type SearchTab = 'users' | 'posts';

@Component({
  selector: 'app-search',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, AvatarComponent, SkeletonComponent, EmptyStateComponent],
  template: `
    <div class="heading">
      <h1>Search</h1>
    </div>

    <section class="card search-card">
      <form class="row search-form-row" (ngSubmit)="submitSearch()" role="search">
        <input
          class="query grow search-input"
          type="search"
          name="q"
          [(ngModel)]="queryInput"
          maxlength="120"
          aria-label="Search"
          placeholder="Search people or posts..."
        />
        <div class="search-form-actions">
          @if (queryInput.trim().length > 0) {
            <button type="button" class="secondary" (click)="clearSearch()">Clear</button>
          }
          <button type="submit" class="primary" [disabled]="loading()">Search</button>
        </div>
      </form>
      @if (validationError()) {
        <p class="small validation-msg" role="alert">
          {{ validationError() }}
        </p>
      }

      <div class="search-tabs" role="tablist" aria-label="Search result types">
        <button
          id="tab-users"
          type="button"
          role="tab"
          class="search-tab"
          [class.active]="activeTab() === 'users'"
          [attr.aria-selected]="activeTab() === 'users'"
          aria-controls="panel-users"
          [attr.tabindex]="activeTab() === 'users' ? 0 : -1"
          (click)="switchTab('users')"
          (keydown)="onTabKeydown($event, 'users')"
        >
          <span>People</span>
          @if (activeQuery() && !usersLoading() && !usersError()) {
            <span class="tab-count"> · {{ userTotalCount() }}</span>
          }
        </button>
        <button
          id="tab-posts"
          type="button"
          role="tab"
          class="search-tab"
          [class.active]="activeTab() === 'posts'"
          [attr.aria-selected]="activeTab() === 'posts'"
          aria-controls="panel-posts"
          [attr.tabindex]="activeTab() === 'posts' ? 0 : -1"
          (click)="switchTab('posts')"
          (keydown)="onTabKeydown($event, 'posts')"
        >
          <span>Posts</span>
          @if (activeQuery() && !postsLoading() && !postsError()) {
            <span class="tab-count"> · {{ postTotalCount() }}</span>
          }
        </button>
      </div>
    </section>

    @if (!activeQuery()) {
      <app-empty-state
        title="Start searching"
        message="Enter a name, username, or topic above to search community members and posts."
      />
    } @else if (activeLoading()) {
      <div class="search-loading-wrap">
        <div class="card search-status-card" role="status" aria-live="polite">
          <span class="status-label">Searching for “{{ activeQuery() }}”…</span>
        </div>
        <app-skeleton [variant]="activeTab() === 'users' ? 'card' : 'post'" [count]="3" />
      </div>
    } @else if (activeError()) {
      <section class="card search-error-card">
        <div class="error-banner search-error-banner" role="alert">
          <span>{{ activeError() }}</span>
          <button type="button" class="secondary" (click)="retrySearch()">Retry</button>
        </div>
        <p class="small search-error-note">
          No cached or unauthorized results are displayed while search is unavailable.
        </p>
      </section>
    } @else {
      @if (activeTab() === 'users') {
        <section id="panel-users" role="tabpanel" aria-labelledby="tab-users" class="card results-card">
          <div class="results-head">
            <h2 class="title">People · {{ userTotalCount() }} {{ userTotalCount() === 1 ? 'result' : 'results' }}</h2>
          </div>

          @if (users().length === 0) {
            <app-empty-state
              [embedded]="true"
              title="No matching users"
              [message]="emptyUsersMessage()"
            >
              <button type="button" class="secondary empty-action" (click)="clearSearch()">Clear search</button>
            </app-empty-state>
          } @else {
            <div class="result-list">
              @for (user of users(); track user.id) {
                <div class="result-row">
                  <a [routerLink]="['/users', user.id]" class="result-avatar-link" tabindex="-1" aria-hidden="true">
                    <app-avatar [src]="user.avatarUrl" [name]="user.displayName || user.username" size="md" />
                  </a>
                  <div class="grow result-detail">
                    <div class="name">
                      <a [routerLink]="['/users', user.id]">{{ user.displayName || user.username }}</a>
                    </div>
                    <div class="small">@{{ user.username }}</div>
                    @if (user.bio) {
                      <p class="small result-bio">{{ user.bio }}</p>
                    }
                  </div>
                  <a class="secondary result-action" [routerLink]="['/users', user.id]">View profile</a>
                </div>
              }
            </div>
          }
        </section>
      } @else {
        <section id="panel-posts" role="tabpanel" aria-labelledby="tab-posts">
          @if (posts().length === 0) {
            <section class="card results-card">
              <div class="results-head">
                <h2 class="title">Posts · 0 results</h2>
              </div>
              <app-empty-state
                [embedded]="true"
                title="No matching posts"
                [message]="emptyPostsMessage()"
              >
                <button type="button" class="secondary empty-action" (click)="clearSearch()">Clear search</button>
              </app-empty-state>
            </section>
          } @else {
            <div class="card results-head-card">
              <h2 class="title">Posts · {{ postTotalCount() }} {{ postTotalCount() === 1 ? 'result' : 'results' }}</h2>
            </div>
            @for (post of posts(); track post.id) {
              <article class="card post post-card">
                <div class="row">
                  <a [routerLink]="['/users', post.authorId]" class="result-avatar-link" tabindex="-1" aria-hidden="true">
                    <app-avatar [name]="post.authorDisplayName || post.authorUsername" size="md" />
                  </a>
                  <div class="grow post-meta">
                    <div class="name">
                      <a [routerLink]="['/users', post.authorId]">{{ post.authorDisplayName || post.authorUsername }}</a>
                    </div>
                    <div class="small">
                      @{{ post.authorUsername }} ·
                      <time [attr.datetime]="post.createdAtUtc">{{ post.createdAtUtc | date: 'mediumDate' }}</time>
                      · <span class="audience-badge">{{ formatAudience(post.audience) }}</span>
                    </div>
                  </div>
                </div>
                <p class="post-content">{{ post.content }}</p>
                <div class="stats">
                  <span>♡ {{ post.likeCount }} {{ post.likeCount === 1 ? 'like' : 'likes' }}</span>
                  <span>{{ post.commentCount }} {{ post.commentCount === 1 ? 'comment' : 'comments' }}</span>
                </div>
              </article>
            }
          }
        </section>
      }

      @if (showPagination()) {
        <div class="row spread pagination-bar card">
          <span class="small">
            Page {{ page() }} of {{ activeTotalPages() }} ({{ activeCount() }} {{ activeTab() === 'users' ? 'users' : 'posts' }})
          </span>
          <div class="row pagination-actions">
            <button
              type="button"
              class="secondary"
              [disabled]="page() <= 1 || activeLoading()"
              (click)="goToPage(page() - 1)"
            >
              Previous
            </button>
            <button
              type="button"
              class="secondary"
              [disabled]="!activeHasMore() || activeLoading()"
              (click)="goToPage(page() + 1)"
            >
              Next
            </button>
          </div>
        </div>
      }
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .search-card { padding: 19px 19px 0; overflow: hidden; }
    .search-form-row { flex-wrap: wrap; gap: 10px; }
    .search-input {
      flex: 1 1 200px;
      min-height: 44px;
      border-radius: 13px;
      padding: 11px 15px;
    }
    .search-form-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .validation-msg {
      color: var(--err-text);
      margin: 10px 0 0;
    }
    .search-tabs {
      display: flex;
      gap: 24px;
      margin-top: 16px;
      border-top: 1px solid var(--line);
      overflow-x: auto;
      scrollbar-width: none;
    }
    .search-tab {
      position: relative;
      display: inline-flex;
      align-items: center;
      padding: 14px 2px;
      min-height: 44px;
      font-weight: 750;
      font-size: 14px;
      color: var(--muted);
      white-space: nowrap;
      border-bottom: 3px solid transparent;
      transition: color 0.15s ease, border-color 0.15s ease;
    }
    .search-tab:hover {
      color: var(--ink);
    }
    .search-tab.active {
      color: var(--brand-text);
      border-bottom-color: var(--brand);
    }
    .search-tab:focus-visible {
      outline-offset: -3px;
      border-radius: 8px;
    }
    .search-loading-wrap {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .search-status-card {
      margin-bottom: 0;
      padding: 14px 19px;
    }
    .status-label {
      color: var(--muted);
      font-weight: 600;
    }
    .search-error-card {
      padding: 19px;
    }
    .search-error-banner {
      margin-bottom: 10px;
    }
    .search-error-note {
      margin: 0;
    }
    .results-card {
      padding: 0;
      overflow: hidden;
    }
    .results-head {
      padding: 18px 19px 12px;
      border-bottom: 1px solid var(--line);
    }
    .results-head .title,
    .results-head-card .title {
      margin: 0;
    }
    .results-head-card {
      padding: 16px 19px;
      margin-bottom: 12px;
    }
    .post-meta {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .result-row {
      display: flex;
      align-items: center;
      gap: 13px;
      padding: 15px 19px;
      border-bottom: 1px solid var(--line);
      min-width: 0;
    }
    .result-row:last-child {
      border-bottom: 0;
    }
    .result-avatar-link {
      display: inline-flex;
      flex-shrink: 0;
      border-radius: 50%;
    }
    .result-detail {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .result-detail .name a:hover {
      text-decoration: underline;
    }
    .result-bio {
      margin: 4px 0 0;
      overflow: hidden;
      text-overflow: ellipsis;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow-wrap: anywhere;
    }
    .result-action {
      flex-shrink: 0;
    }
    .empty-action {
      margin-top: 16px;
    }
    .audience-badge {
      font-weight: 650;
      color: var(--ink);
    }
    .post-card .name a:hover {
      text-decoration: underline;
    }
    .pagination-bar {
      flex-wrap: wrap;
      gap: 10px;
      padding: 14px 19px;
    }
    .pagination-actions {
      gap: 8px;
      flex-shrink: 0;
    }
    @media (max-width: 767px) {
      .search-card {
        padding: 15px 15px 0;
      }
      .search-form-row {
        flex-direction: column;
        align-items: stretch;
      }
      .search-input {
        flex: none;
        width: 100%;
      }
      .search-form-actions {
        justify-content: flex-end;
      }
      .search-tabs {
        gap: 18px;
        margin-top: 12px;
      }
      .results-head,
      .results-head-card {
        padding: 15px 15px 11px;
      }
      .result-row {
        flex-wrap: wrap;
        gap: 10px;
        padding: 13px 15px;
      }
      .result-detail {
        min-width: 120px;
      }
      .result-action {
        margin-left: auto;
        padding: 8px 12px;
        font-size: 13px;
      }
      .search-error-card,
      .pagination-bar {
        padding: 15px;
      }
    }
  `]
})
export class SearchComponent implements OnInit {
  private readonly searchService = inject(SearchService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageSize = 10;
  private searchRequestId = 0;
  private lastFetchedQuery: string | null = null;
  private lastFetchedPage: number | null = null;
  private activeUsersSub?: Subscription;
  private activePostsSub?: Subscription;

  queryInput = '';
  readonly activeQuery = signal('');
  readonly activeTab = signal<SearchTab>('users');
  readonly page = signal(1);

  readonly users = signal<UserSearchItemResponse[]>([]);
  readonly userTotalCount = signal(0);
  readonly userHasMore = signal(false);
  readonly usersLoading = signal(false);
  readonly usersError = signal<string | null>(null);

  readonly posts = signal<PostResponse[]>([]);
  readonly postTotalCount = signal(0);
  readonly postHasMore = signal(false);
  readonly postsLoading = signal(false);
  readonly postsError = signal<string | null>(null);

  readonly loading = computed(() => this.usersLoading() || this.postsLoading());
  readonly activeLoading = computed(() =>
    this.activeTab() === 'users' ? this.usersLoading() : this.postsLoading()
  );
  readonly activeError = computed(() =>
    this.activeTab() === 'users' ? this.usersError() : this.postsError()
  );
  readonly errorMessage = computed(() => this.activeError());
  readonly validationError = signal<string | null>(null);

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      this.cancelInFlight();
    });

    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const q = (params.get('q') ?? '').trim();
        const tabParam = params.get('tab');
        const tab: SearchTab = tabParam === 'posts' ? 'posts' : 'users';
        const parsedPage = Number.parseInt(params.get('page') ?? '1', 10);
        const nextPage = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

        this.queryInput = q;
        this.activeTab.set(tab);
        this.page.set(nextPage);

        if (!q) {
          this.resetSearchState();
          this.validationError.set(null);
          return;
        }

        if (q.length > 100) {
          this.resetSearchState();
          this.validationError.set('Search query cannot exceed 100 characters.');
          return;
        }

        this.validationError.set(null);
        this.activeQuery.set(q);
        if (this.lastFetchedQuery === q && this.lastFetchedPage === nextPage) {
          return;
        }
        this.executeSearch(q, nextPage);
      });
  }

  submitSearch(): void {
    const trimmed = this.queryInput.trim();
    if (!trimmed) {
      this.clearSearch();
      return;
    }

    if (trimmed.length > 100) {
      this.validationError.set('Search query cannot exceed 100 characters.');
      return;
    }

    this.validationError.set(null);
    if (trimmed === this.activeQuery() && this.page() === 1 && (this.usersError() || this.postsError())) {
      this.executeSearch(trimmed, 1);
      return;
    }
    void this.router.navigate(['/search'], {
      queryParams: { q: trimmed, tab: this.activeTab(), page: 1 }
    });
  }

  clearSearch(): void {
    this.queryInput = '';
    this.validationError.set(null);
    this.resetSearchState();
    void this.router.navigate(['/search']);
  }

  switchTab(tab: SearchTab): void {
    const q = this.activeQuery();
    this.activeTab.set(tab);
    if (!q) {
      return;
    }
    void this.router.navigate(['/search'], {
      queryParams: { q, tab, page: 1 }
    });
  }

  onTabKeydown(event: KeyboardEvent, currentTab: SearchTab): void {
    let nextTab: SearchTab | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      nextTab = currentTab === 'users' ? 'posts' : 'users';
    } else if (event.key === 'Home') {
      nextTab = 'users';
    } else if (event.key === 'End') {
      nextTab = 'posts';
    }

    if (!nextTab) {
      return;
    }

    event.preventDefault();
    this.switchTab(nextTab);
    if (typeof document !== 'undefined') {
      document.getElementById(nextTab === 'users' ? 'tab-users' : 'tab-posts')?.focus();
    }
  }

  goToPage(nextPage: number): void {
    const q = this.activeQuery();
    if (!q || nextPage < 1) {
      return;
    }
    void this.router.navigate(['/search'], {
      queryParams: { q, tab: this.activeTab(), page: nextPage }
    });
  }

  retrySearch(): void {
    const q = this.activeQuery();
    if (q) {
      this.executeSearch(q, this.page());
    }
  }

  activeCount(): number {
    return this.activeTab() === 'users' ? this.userTotalCount() : this.postTotalCount();
  }

  activeHasMore(): boolean {
    return this.activeTab() === 'users' ? this.userHasMore() : this.postHasMore();
  }

  activeTotalPages(): number {
    return Math.max(1, Math.ceil(this.activeCount() / this.pageSize));
  }

  showPagination(): boolean {
    if (this.activeError()) {
      return false;
    }
    return this.activeTotalPages() > 1 || (this.page() > 1 && this.activeCount() > 0);
  }

  emptyUsersMessage(): string {
    return `No matching users found for "${this.activeQuery()}". Try another name or username.`;
  }

  emptyPostsMessage(): string {
    return `No matching posts found for "${this.activeQuery()}". Only visible public and authorized posts appear here.`;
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

  private cancelInFlight(): void {
    this.activeUsersSub?.unsubscribe();
    this.activePostsSub?.unsubscribe();
    this.activeUsersSub = undefined;
    this.activePostsSub = undefined;
  }

  private resetSearchState(): void {
    this.searchRequestId++;
    this.cancelInFlight();
    this.lastFetchedQuery = null;
    this.lastFetchedPage = null;
    this.activeQuery.set('');
    this.users.set([]);
    this.userTotalCount.set(0);
    this.userHasMore.set(false);
    this.usersLoading.set(false);
    this.usersError.set(null);
    this.posts.set([]);
    this.postTotalCount.set(0);
    this.postHasMore.set(false);
    this.postsLoading.set(false);
    this.postsError.set(null);
  }

  private executeSearch(query: string, page: number): void {
    const requestId = ++this.searchRequestId;
    this.cancelInFlight();
    this.lastFetchedQuery = query;
    this.lastFetchedPage = page;

    // Clear stale results before issuing new search so loading/error never shows old data
    this.users.set([]);
    this.userTotalCount.set(0);
    this.userHasMore.set(false);
    this.usersError.set(null);
    this.usersLoading.set(true);

    this.posts.set([]);
    this.postTotalCount.set(0);
    this.postHasMore.set(false);
    this.postsError.set(null);
    this.postsLoading.set(true);

    this.activeUsersSub = this.searchService.searchUsers(query, page, this.pageSize).subscribe({
      next: (res) => {
        if (requestId !== this.searchRequestId) return;
        this.users.set(res.users);
        this.userTotalCount.set(res.totalCount);
        this.userHasMore.set(res.hasMore);
        this.usersLoading.set(false);
      },
      error: (err) => {
        if (requestId !== this.searchRequestId) return;
        this.users.set([]);
        this.userTotalCount.set(0);
        this.userHasMore.set(false);
        this.usersError.set(err?.error?.message ?? 'Unable to complete search right now.');
        this.usersLoading.set(false);
      }
    });

    this.activePostsSub = this.searchService.searchPosts(query, page, this.pageSize).subscribe({
      next: (res) => {
        if (requestId !== this.searchRequestId) return;
        this.posts.set(res.posts);
        this.postTotalCount.set(res.totalCount);
        this.postHasMore.set(res.hasMore);
        this.postsLoading.set(false);
      },
      error: (err) => {
        if (requestId !== this.searchRequestId) return;
        this.posts.set([]);
        this.postTotalCount.set(0);
        this.postHasMore.set(false);
        this.postsError.set(err?.error?.message ?? 'Unable to complete search right now.');
        this.postsLoading.set(false);
      }
    });
  }
}
