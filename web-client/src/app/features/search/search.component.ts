import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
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

    <section class="card">
      <form class="row search-form-row" (ngSubmit)="submitSearch()">
        <input
          class="query grow"
          type="search"
          name="q"
          [(ngModel)]="queryInput"
          maxlength="120"
          aria-label="Search"
          placeholder="Search people or posts..."
        />
        @if (queryInput.trim().length > 0) {
          <button type="button" class="secondary" (click)="clearSearch()">Clear</button>
        }
        <button type="submit" class="primary" [disabled]="loading()">Search</button>
      </form>
      @if (validationError()) {
        <p class="small" style="color: var(--err-text); margin: 10px 0 0" role="alert">
          {{ validationError() }}
        </p>
      }
    </section>

    <div class="tabs" role="tablist" aria-label="Search result types">
      <button
        id="tab-users"
        type="button"
        role="tab"
        class="chip"
        [class.active]="activeTab() === 'users'"
        [attr.aria-selected]="activeTab() === 'users'"
        (click)="switchTab('users')"
      >
        People · {{ userTotalCount() }}
      </button>
      <button
        id="tab-posts"
        type="button"
        role="tab"
        class="chip"
        [class.active]="activeTab() === 'posts'"
        [attr.aria-selected]="activeTab() === 'posts'"
        (click)="switchTab('posts')"
      >
        Posts · {{ postTotalCount() }}
      </button>
    </div>

    @if (!activeQuery()) {
      <app-empty-state
        title="Start searching"
        message="Enter a name, username, or topic above to search community members and posts."
      />
    } @else if (loading()) {
      <app-skeleton [variant]="activeTab() === 'users' ? 'card' : 'post'" [count]="3" />
    } @else if (errorMessage()) {
      <div class="error-banner" role="alert">
        <span>{{ errorMessage() }}</span>
        <button type="button" class="secondary" (click)="retrySearch()">Retry</button>
      </div>
    } @else {
      @if (activeTab() === 'users') {
        <section id="panel-users" role="tabpanel" aria-labelledby="tab-users" class="card">
          <h2 class="title">People · {{ userTotalCount() }} {{ userTotalCount() === 1 ? 'result' : 'results' }}</h2>

          @if (users().length === 0) {
            <p class="small" style="margin: 0">No matching users found for "{{ activeQuery() }}".</p>
          } @else {
            @for (user of users(); track user.id) {
              <div class="person">
                <a [routerLink]="['/users', user.id]">
                  <app-avatar [src]="user.avatarUrl" [name]="user.displayName || user.username" size="lg" />
                </a>
                <div class="grow">
                  <div class="name">
                    <a [routerLink]="['/users', user.id]">{{ user.displayName || user.username }}</a>
                  </div>
                  <div class="small">@{{ user.username }}</div>
                </div>
                <a class="secondary" [routerLink]="['/users', user.id]">View profile</a>
              </div>
            }
          }
        </section>
      } @else {
        <section id="panel-posts" role="tabpanel" aria-labelledby="tab-posts">
          @if (posts().length === 0) {
            <section class="card">
              <h2 class="title">Posts · 0 results</h2>
              <p class="small" style="margin: 0">No matching posts found for "{{ activeQuery() }}".</p>
            </section>
          } @else {
            @for (post of posts(); track post.id) {
              <article class="card post post-card">
                <div class="row">
                  <a [routerLink]="['/users', post.authorId]">
                    <app-avatar [name]="post.authorDisplayName || post.authorUsername" size="md" />
                  </a>
                  <div class="grow">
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

      @if (activeTotalPages() > 1) {
        <div class="row spread pagination-bar card" style="flex-wrap: wrap">
          <span class="small">
            Page {{ page() }} of {{ activeTotalPages() }} ({{ activeCount() }} {{ activeTab() === 'users' ? 'users' : 'posts' }})
          </span>
          <div class="row">
            <button type="button" class="secondary" [disabled]="page() <= 1" (click)="goToPage(page() - 1)">
              Previous
            </button>
            <button type="button" class="secondary" [disabled]="!activeHasMore()" (click)="goToPage(page() + 1)">
              Next
            </button>
          </div>
        </div>
      }
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .search-form-row { flex-wrap: wrap; }
    .search-form-row .query { flex: 1 1 180px; }
  `]
})
export class SearchComponent implements OnInit {
  private readonly searchService = inject(SearchService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly pageSize = 10;

  queryInput = '';
  readonly activeQuery = signal('');
  readonly activeTab = signal<SearchTab>('users');
  readonly page = signal(1);

  readonly users = signal<UserSearchItemResponse[]>([]);
  readonly userTotalCount = signal(0);
  readonly userHasMore = signal(false);

  readonly posts = signal<PostResponse[]>([]);
  readonly postTotalCount = signal(0);
  readonly postHasMore = signal(false);

  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly validationError = signal<string | null>(null);

  ngOnInit(): void {
    this.route.queryParamMap.subscribe((params) => {
      const q = (params.get('q') ?? '').trim();
      const tabParam = params.get('tab');
      const tab: SearchTab = tabParam === 'posts' ? 'posts' : 'users';
      const parsedPage = Number.parseInt(params.get('page') ?? '1', 10);
      const nextPage = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

      this.queryInput = q;
      this.activeTab.set(tab);
      this.page.set(nextPage);

      if (!q) {
        this.activeQuery.set('');
        this.users.set([]);
        this.posts.set([]);
        this.userTotalCount.set(0);
        this.postTotalCount.set(0);
        this.errorMessage.set(null);
        return;
      }

      if (q.length > 100) {
        this.validationError.set('Search query cannot exceed 100 characters.');
        return;
      }

      this.validationError.set(null);
      this.activeQuery.set(q);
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
    void this.router.navigate(['/search'], {
      queryParams: { q: trimmed, tab: this.activeTab(), page: 1 }
    });
  }

  clearSearch(): void {
    this.queryInput = '';
    this.validationError.set(null);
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

  private executeSearch(query: string, page: number): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    let pending = 2;
    const finish = () => {
      pending--;
      if (pending <= 0) {
        this.loading.set(false);
      }
    };

    this.searchService.searchUsers(query, page, this.pageSize).subscribe({
      next: (res) => {
        this.users.set(res.users);
        this.userTotalCount.set(res.totalCount);
        this.userHasMore.set(res.hasMore);
        finish();
      },
      error: (err) => {
        this.errorMessage.set(err?.error?.message ?? 'Unable to complete search right now.');
        finish();
      }
    });

    this.searchService.searchPosts(query, page, this.pageSize).subscribe({
      next: (res) => {
        this.posts.set(res.posts);
        this.postTotalCount.set(res.totalCount);
        this.postHasMore.set(res.hasMore);
        finish();
      },
      error: (err) => {
        this.errorMessage.set(err?.error?.message ?? 'Unable to complete search right now.');
        finish();
      }
    });
  }
}
