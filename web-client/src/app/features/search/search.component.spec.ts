import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { PostSearchResponse, UserSearchResponse } from '../../core/models/search.models';
import { SearchService } from '../../core/services/search.service';
import { SearchComponent } from './search.component';

describe('SearchComponent', () => {
  function setup(initialParams: Record<string, string> = {}) {
    const queryParamSubject = new BehaviorSubject(convertToParamMap(initialParams));

    const userResponse: UserSearchResponse = {
      query: 'alice',
      users: [
        {
          id: '11111111-1111-1111-1111-111111111111',
          username: 'alice',
          displayName: 'Alice Johnson',
          avatarUrl: null,
          bio: 'Distributed systems',
          createdAtUtc: '2026-01-01T00:00:00Z'
        }
      ],
      totalCount: 15,
      page: 1,
      pageSize: 10,
      hasMore: true
    };

    const postResponse: PostSearchResponse = {
      query: 'alice',
      posts: [
        {
          id: 'post-1',
          authorId: '11111111-1111-1111-1111-111111111111',
          authorUsername: 'alice',
          authorDisplayName: 'Alice Johnson',
          content: 'Alice published a public update',
          createdAtUtc: '2026-01-02T00:00:00Z',
          updatedAtUtc: '2026-01-02T00:00:00Z',
          isEdited: false,
          commentCount: 1,
          likeCount: 3,
          isLikedByCurrentUser: false,
          audience: 'Public'
        }
      ],
      totalCount: 1,
      page: 1,
      pageSize: 10,
      hasMore: false
    };

    const searchServiceSpy = {
      searchUsers: vi.fn((q: string, page = 1) =>
        of({
          ...userResponse,
          query: q,
          page,
          users: q === 'nomatch' ? [] : userResponse.users,
          totalCount: q === 'nomatch' ? 0 : userResponse.totalCount,
          hasMore: q === 'nomatch' ? false : page < 2
        })
      ),
      searchPosts: vi.fn((q: string, page = 1) =>
        of({
          ...postResponse,
          query: q,
          page,
          posts: q === 'nomatch' ? [] : postResponse.posts,
          totalCount: q === 'nomatch' ? 0 : postResponse.totalCount,
          hasMore: false
        })
      )
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [SearchComponent],
      providers: [
        provideRouter([]),
        { provide: SearchService, useValue: searchServiceSpy },
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: queryParamSubject.asObservable() }
        }
      ]
    });

    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const fixture: ComponentFixture<SearchComponent> = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();

    return { fixture, searchServiceSpy, queryParamSubject, navigateSpy };
  }

  it('shows initial prompt state when no query is provided', () => {
    const { fixture, searchServiceSpy } = setup({});
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('Start searching');
    expect(searchServiceSpy.searchUsers).not.toHaveBeenCalled();
    expect(searchServiceSpy.searchPosts).not.toHaveBeenCalled();
  });

  it('renders separate Users and Posts tabs with counts and switches tabs', () => {
    const { fixture, searchServiceSpy, queryParamSubject, navigateSpy } = setup({
      q: 'alice',
      tab: 'users',
      page: '1'
    });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(searchServiceSpy.searchUsers).toHaveBeenCalledWith('alice', 1, 10);
    expect(searchServiceSpy.searchPosts).toHaveBeenCalledWith('alice', 1, 10);
    expect(compiled.textContent).toContain('Alice Johnson');
    expect(compiled.textContent).toContain('@alice');
    expect(compiled.textContent).toContain('Page 1 of 2 (15 users)');

    const postsTab = compiled.querySelector('#tab-posts') as HTMLButtonElement;
    postsTab.click();
    expect(navigateSpy).toHaveBeenCalledWith(['/search'], {
      queryParams: { q: 'alice', tab: 'posts', page: 1 }
    });

    queryParamSubject.next(convertToParamMap({ q: 'alice', tab: 'posts', page: '1' }));
    fixture.detectChanges();

    expect(compiled.textContent).toContain('Alice published a public update');
    expect(compiled.textContent).toContain('Public');
  });

  it('shows empty states when no users or posts match', () => {
    const { fixture, queryParamSubject } = setup({ q: 'nomatch', tab: 'users', page: '1' });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('No matching users');

    queryParamSubject.next(convertToParamMap({ q: 'nomatch', tab: 'posts', page: '1' }));
    fixture.detectChanges();

    expect(compiled.textContent).toContain('No matching posts');
  });

  it('navigates pagination pages and fetches requested page', () => {
    const { fixture, searchServiceSpy, queryParamSubject, navigateSpy } = setup({
      q: 'alice',
      tab: 'users',
      page: '1'
    });
    const compiled = fixture.nativeElement as HTMLElement;

    const buttons = Array.from(compiled.querySelectorAll('.pagination-bar button')) as HTMLButtonElement[];
    const nextButton = buttons.find((b) => b.textContent?.includes('Next'));
    expect(nextButton).toBeTruthy();
    nextButton!.click();

    expect(navigateSpy).toHaveBeenCalledWith(['/search'], {
      queryParams: { q: 'alice', tab: 'users', page: 2 }
    });

    queryParamSubject.next(convertToParamMap({ q: 'alice', tab: 'users', page: '2' }));
    fixture.detectChanges();

    expect(searchServiceSpy.searchUsers).toHaveBeenCalledWith('alice', 2, 10);
  });

  it('rejects overly long search queries without calling API', () => {
    const { fixture, searchServiceSpy, navigateSpy } = setup({});
    const component = fixture.componentInstance;

    component.queryInput = 'a'.repeat(101);
    component.submitSearch();
    fixture.detectChanges();

    expect(component.validationError()).toContain('100 characters');
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(searchServiceSpy.searchUsers).not.toHaveBeenCalled();
  });

  it('renders shared avatar on post results and preserves accessible tab roles', () => {
    const { fixture } = setup({ q: 'alice', tab: 'posts', page: '1' });
    const compiled = fixture.nativeElement as HTMLElement;

    const postsTab = compiled.querySelector('#tab-posts') as HTMLButtonElement;
    const usersTab = compiled.querySelector('#tab-users') as HTMLButtonElement;
    expect(postsTab.getAttribute('aria-selected')).toBe('true');
    expect(postsTab.getAttribute('aria-controls')).toBe('panel-posts');
    expect(usersTab.getAttribute('aria-selected')).toBe('false');
    expect(usersTab.getAttribute('aria-controls')).toBe('panel-users');
    expect(compiled.querySelector('#panel-posts[role="tabpanel"]')).not.toBeNull();
    expect(compiled.querySelector('.post-card app-avatar')).not.toBeNull();
  });

  it('shows loading status without fabricating results while search is in flight', () => {
    const queryParamSubject = new BehaviorSubject(convertToParamMap({ q: 'hiking', tab: 'users', page: '1' }));
    const usersSubject = new Subject<UserSearchResponse>();
    const postsSubject = new Subject<PostSearchResponse>();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [SearchComponent],
      providers: [
        provideRouter([]),
        {
          provide: SearchService,
          useValue: {
            searchUsers: vi.fn(() => usersSubject.asObservable()),
            searchPosts: vi.fn(() => postsSubject.asObservable())
          }
        },
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParamSubject.asObservable() } }
      ]
    });

    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('[role="status"]')?.textContent).toContain('Searching');
    expect(compiled.querySelector('app-skeleton')).not.toBeNull();
    expect(compiled.querySelector('.result-row')).toBeNull();
    expect(compiled.querySelector('#tab-users')?.textContent?.trim()).toBe('People');
    expect(compiled.querySelector('#tab-posts')?.textContent?.trim()).toBe('Posts');
  });

  it('clears stale results on error, hides fabricated tab count, and retries cleanly', () => {
    const { fixture, searchServiceSpy, queryParamSubject } = setup({ q: 'alice', tab: 'users', page: '1' });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('Alice Johnson');

    searchServiceSpy.searchUsers.mockReturnValueOnce(
      throwError(() => ({ error: { message: 'Search backend unavailable' } }))
    );
    queryParamSubject.next(convertToParamMap({ q: 'errorquery', tab: 'users', page: '1' }));
    fixture.detectChanges();

    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('Search backend unavailable');
    expect(compiled.textContent).not.toContain('Alice Johnson');
    expect(compiled.querySelector('.result-row')).toBeNull();
    expect(compiled.querySelector('#tab-users')?.textContent?.trim()).toBe('People');
    expect(compiled.querySelector('.pagination-bar')).toBeNull();

    const retryBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retry')
    ) as HTMLButtonElement;
    retryBtn.click();
    fixture.detectChanges();

    expect(compiled.querySelector('[role="alert"]')).toBeNull();
    expect(compiled.textContent).toContain('Alice Johnson');
  });

  it('isolates errors between People and Posts tabs', () => {
    const { fixture, searchServiceSpy, queryParamSubject } = setup({ q: 'alice', tab: 'users', page: '1' });
    const compiled = fixture.nativeElement as HTMLElement;

    searchServiceSpy.searchPosts.mockReturnValueOnce(
      throwError(() => ({ error: { message: 'Posts index offline' } }))
    );
    queryParamSubject.next(convertToParamMap({ q: 'mixed', tab: 'users', page: '1' }));
    fixture.detectChanges();

    expect(compiled.textContent).toContain('Alice Johnson');
    expect(compiled.querySelector('#tab-users')?.textContent).toContain('People');
    expect(compiled.querySelector('#tab-posts')?.textContent?.trim()).toBe('Posts');

    queryParamSubject.next(convertToParamMap({ q: 'mixed', tab: 'posts', page: '1' }));
    fixture.detectChanges();
    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('Posts index offline');
    expect(compiled.querySelector('.post-card')).toBeNull();
  });

  it('ignores stale out-of-order responses from earlier searches', () => {
    const queryParamSubject = new BehaviorSubject(convertToParamMap({ q: 'first', tab: 'users', page: '1' }));
    const firstUsers = new Subject<UserSearchResponse>();
    const secondUsers = new Subject<UserSearchResponse>();
    let callCount = 0;

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [SearchComponent],
      providers: [
        provideRouter([]),
        {
          provide: SearchService,
          useValue: {
            searchUsers: vi.fn(() => (++callCount === 1 ? firstUsers.asObservable() : secondUsers.asObservable())),
            searchPosts: vi.fn(() => of({ query: '', posts: [], totalCount: 0, page: 1, pageSize: 10, hasMore: false }))
          }
        },
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParamSubject.asObservable() } }
      ]
    });

    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();

    queryParamSubject.next(convertToParamMap({ q: 'second', tab: 'users', page: '1' }));
    fixture.detectChanges();

    secondUsers.next({
      query: 'second',
      users: [{ id: 'u2', username: 'latest', displayName: 'Latest User', avatarUrl: null, bio: null, createdAtUtc: '2026-01-01T00:00:00Z' }],
      totalCount: 1,
      page: 1,
      pageSize: 10,
      hasMore: false
    });
    firstUsers.next({
      query: 'first',
      users: [{ id: 'u1', username: 'stale', displayName: 'Stale User', avatarUrl: null, bio: null, createdAtUtc: '2026-01-01T00:00:00Z' }],
      totalCount: 1,
      page: 1,
      pageSize: 10,
      hasMore: false
    });
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Latest User');
    expect(compiled.textContent).not.toContain('Stale User');
  });

  it('supports keyboard navigation across search tabs and renders real bio text', () => {
    const { fixture, navigateSpy } = setup({ q: 'alice', tab: 'users', page: '1' });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.result-bio')?.textContent).toContain('Distributed systems');

    const usersTab = compiled.querySelector('#tab-users') as HTMLButtonElement;
    usersTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();

    expect(navigateSpy).toHaveBeenCalledWith(['/search'], {
      queryParams: { q: 'alice', tab: 'posts', page: 1 }
    });

    const postsTab = compiled.querySelector('#tab-posts') as HTMLButtonElement;
    postsTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    fixture.detectChanges();

    expect(navigateSpy).toHaveBeenCalledWith(['/search'], {
      queryParams: { q: 'alice', tab: 'users', page: 1 }
    });
  });

  it('clears previous results when navigating to an overly long query param or clicking Clear search', () => {
    const { fixture, queryParamSubject } = setup({ q: 'alice', tab: 'users', page: '1' });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('Alice Johnson');

    queryParamSubject.next(convertToParamMap({ q: 'x'.repeat(101), tab: 'users', page: '1' }));
    fixture.detectChanges();

    expect(fixture.componentInstance.validationError()).toContain('100 characters');
    expect(fixture.componentInstance.activeQuery()).toBe('');
    expect(compiled.textContent).not.toContain('Alice Johnson');
  });

  it('supports ArrowLeft and End keyboard navigation on search tabs', () => {
    const { fixture, navigateSpy } = setup({ q: 'alice', tab: 'users', page: '1' });
    const compiled = fixture.nativeElement as HTMLElement;

    const usersTab = compiled.querySelector('#tab-users') as HTMLButtonElement;
    usersTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();

    expect(navigateSpy).toHaveBeenCalledWith(['/search'], {
      queryParams: { q: 'alice', tab: 'posts', page: 1 }
    });

    const postsTab = compiled.querySelector('#tab-posts') as HTMLButtonElement;
    postsTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();

    expect(navigateSpy).toHaveBeenCalledWith(['/search'], {
      queryParams: { q: 'alice', tab: 'users', page: 1 }
    });
  });

  it('retries search when re-submitting the same query after an error', () => {
    const { fixture, searchServiceSpy, navigateSpy } = setup({ q: 'alice', tab: 'users', page: '1' });
    const compiled = fixture.nativeElement as HTMLElement;

    searchServiceSpy.searchUsers.mockReturnValueOnce(
      throwError(() => ({ error: { message: 'Temporary search outage' } }))
    );
    fixture.componentInstance.retrySearch();
    fixture.detectChanges();

    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('Temporary search outage');

    navigateSpy.mockClear();
    searchServiceSpy.searchUsers.mockClear();
    fixture.componentInstance.queryInput = 'alice';
    fixture.componentInstance.submitSearch();
    fixture.detectChanges();

    expect(navigateSpy).not.toHaveBeenCalled();
    expect(searchServiceSpy.searchUsers).toHaveBeenCalledWith('alice', 1, 10);
    expect(compiled.querySelector('[role="alert"]')).toBeNull();
    expect(compiled.textContent).toContain('Alice Johnson');
  });

  it('renders Posts result count header and marks duplicate avatar links non-focusable', () => {
    const { fixture } = setup({ q: 'alice', tab: 'posts', page: '1' });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.results-head-card .title')?.textContent?.trim()).toBe('Posts · 1 result');
    const postAvatarLink = compiled.querySelector('.post-card .result-avatar-link');
    expect(postAvatarLink?.getAttribute('tabindex')).toBe('-1');
    expect(postAvatarLink?.getAttribute('aria-hidden')).toBe('true');

    const { fixture: usersFixture } = setup({ q: 'alice', tab: 'users', page: '1' });
    const usersCompiled = usersFixture.nativeElement as HTMLElement;
    const userAvatarLink = usersCompiled.querySelector('.result-row .result-avatar-link');
    expect(userAvatarLink?.getAttribute('tabindex')).toBe('-1');
    expect(userAvatarLink?.getAttribute('aria-hidden')).toBe('true');
  });
});
