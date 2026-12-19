import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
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
    expect(usersTab.getAttribute('aria-selected')).toBe('false');
    expect(compiled.querySelector('#panel-posts[role="tabpanel"]')).not.toBeNull();
    expect(compiled.querySelector('.post-card app-avatar')).not.toBeNull();
  });
});
