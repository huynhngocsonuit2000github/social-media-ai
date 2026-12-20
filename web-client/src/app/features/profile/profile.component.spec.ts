import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ProfileComponent } from './profile.component';
import { AuthService } from '../../core/services/auth.service';
import { FriendService } from '../../core/services/friend.service';
import { PostService } from '../../core/services/post.service';
import { UserProfile } from '../../core/models/auth.models';
import { FeedResponse } from '../../core/models/post.models';

describe('ProfileComponent', () => {
  const ownerUser: UserProfile = {
    id: '11111111-1111-1111-1111-111111111111',
    username: 'alice',
    email: 'alice@example.com',
    displayName: 'Alice',
    avatarUrl: 'https://example.com/alice.png',
    coverUrl: 'https://example.com/alice-cover.png',
    bio: 'Hello world',
    createdAtUtc: '2026-01-01T00:00:00Z',
    updatedAtUtc: '2026-01-01T00:00:00Z'
  };

  const otherUser: UserProfile = {
    id: '22222222-2222-2222-2222-222222222222',
    username: 'bob',
    email: 'bob@example.com',
    displayName: 'Bob',
    avatarUrl: null,
    coverUrl: null,
    bio: 'Bob bio',
    createdAtUtc: '2026-01-01T00:00:00Z',
    updatedAtUtc: '2026-01-01T00:00:00Z'
  };

  interface SetupOptions {
    routeId?: string | null;
    queryParams?: Record<string, string>;
    authenticated?: boolean;
    feedResponse?: FeedResponse;
    feedError?: boolean;
    friendStatus?: 'None' | 'PendingOutgoing' | 'PendingIncoming' | 'Accepted';
  }

  function setupTestBed(options: SetupOptions = {}) {
    const routeId = options.routeId ?? null;
    const authenticated = options.authenticated ?? true;

    const authServiceSpy = {
      loadMe: vi.fn(() => of(ownerUser)),
      getUserProfile: vi.fn(() => of(otherUser)),
      updateProfile: vi.fn(() => of(ownerUser)),
      logout: vi.fn(),
      isAuthenticated: vi.fn(() => authenticated),
      currentUser: (() => (authenticated ? ownerUser : null)) as unknown as AuthService['currentUser']
    };

    const friendServiceSpy = {
      getStatus: vi.fn(() => of({ status: options.friendStatus ?? 'None' })),
      sendRequest: vi.fn(() => of({ status: 'PendingOutgoing' })),
      acceptRequest: vi.fn(() => of({ status: 'Accepted' })),
      rejectRequest: vi.fn(() => of({ status: 'None' })),
      cancelRequest: vi.fn(() => of({ status: 'None' })),
      unfriend: vi.fn(() => of({ status: 'None' }))
    };

    const defaultFeed: FeedResponse = {
      posts: [
        {
          id: 'post-1',
          authorId: routeId ?? ownerUser.id,
          authorUsername: routeId ? 'bob' : 'alice',
          authorDisplayName: routeId ? 'Bob' : 'Alice',
          content: 'Timeline post',
          createdAtUtc: '2026-01-02T00:00:00Z',
          updatedAtUtc: '2026-01-02T00:00:00Z',
          isEdited: false,
          commentCount: 1,
          likeCount: 2,
          isLikedByCurrentUser: false,
          audience: 'Public' as const
        }
      ],
      totalCount: 1
    };

    const postServiceSpy = {
      getFeed: vi.fn(() =>
        options.feedError ? throwError(() => new Error('Network error')) : of(options.feedResponse ?? defaultFeed)
      ),
      likePost: vi.fn((postId: string) =>
        of({ postId, likeCount: 3, isLikedByCurrentUser: true })
      ),
      unlikePost: vi.fn((postId: string) =>
        of({ postId, likeCount: 1, isLikedByCurrentUser: false })
      )
    };

    const routeMock: Record<string, unknown> = {
      paramMap: of(convertToParamMap(routeId ? { id: routeId } : {}))
    };
    if (options.queryParams) {
      routeMock['queryParamMap'] = of(convertToParamMap(options.queryParams));
    }

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authServiceSpy },
        { provide: FriendService, useValue: friendServiceSpy },
        { provide: PostService, useValue: postServiceSpy },
        { provide: ActivatedRoute, useValue: routeMock }
      ]
    });

    const fixture: ComponentFixture<ProfileComponent> = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    return { fixture, authServiceSpy, friendServiceSpy, postServiceSpy };
  }

  it('shows edit form when toggled, shared avatar, and timeline for own profile', () => {
    const { fixture, authServiceSpy, postServiceSpy } = setupTestBed();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.profile-card .profile-cover')).not.toBeNull();
    expect(compiled.querySelector('.profile-card .profile-tabs')).not.toBeNull();
    expect(compiled.querySelector('.profile-intro-card')?.textContent).toContain('Hello world');
    expect(compiled.querySelector('app-avatar')).not.toBeNull();
    expect(compiled.querySelector('.timeline-post')?.textContent).toContain('Timeline post');
    expect(postServiceSpy.getFeed).toHaveBeenCalledWith(50, 0, ownerUser.id);
    expect(postServiceSpy.getFeed).toHaveBeenCalledTimes(1);

    const editToggle = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Edit profile')
    ) as HTMLButtonElement;
    expect(editToggle).toBeTruthy();
    editToggle.click();
    fixture.detectChanges();

    expect(compiled.querySelector('form.edit-form')).not.toBeNull();
    fixture.componentInstance.saveProfile();
    fixture.detectChanges();
    expect(authServiceSpy.updateProfile).toHaveBeenCalledTimes(1);
    expect(compiled.querySelector('.status-banner')?.textContent).toContain('Profile updated.');
  });

  it('hides edit form, loads target user timeline, and sends friend request on another user profile', () => {
    const { fixture, authServiceSpy, friendServiceSpy, postServiceSpy } = setupTestBed({
      routeId: otherUser.id,
      queryParams: { edit: '1' }
    });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(authServiceSpy.getUserProfile).toHaveBeenCalledWith(otherUser.id);
    expect(compiled.querySelector('form.edit-form')).toBeNull();
    expect(fixture.componentInstance.editing()).toBe(false);
    expect(compiled.querySelector('h1')?.textContent).toContain('Bob');
    expect(postServiceSpy.getFeed).toHaveBeenCalledWith(50, 0, otherUser.id);

    const addBtn = compiled.querySelector('.friend-btn-primary') as HTMLButtonElement;
    expect(addBtn.textContent).toContain('Add Friend');
    addBtn.click();
    fixture.detectChanges();

    expect(friendServiceSpy.sendRequest).toHaveBeenCalledWith(otherUser.id);
    expect(compiled.textContent).toContain('Cancel Request');
  });

  it('switches between Posts and About tabs with keyboard navigation and protects other user email', () => {
    const { fixture } = setupTestBed({ routeId: otherUser.id });
    const compiled = fixture.nativeElement as HTMLElement;

    const postsTab = compiled.querySelector('#profile-tab-posts') as HTMLButtonElement;
    const aboutTab = compiled.querySelector('#profile-tab-about') as HTMLButtonElement;
    expect(postsTab.getAttribute('aria-selected')).toBe('true');
    expect(aboutTab.getAttribute('aria-selected')).toBe('false');

    postsTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();

    expect(aboutTab.getAttribute('aria-selected')).toBe('true');
    const aboutPanel = compiled.querySelector('#profile-panel-about');
    expect(aboutPanel?.textContent).toContain('Bob bio');
    expect(aboutPanel?.textContent).not.toContain('bob@example.com');
  });

  it('shows own email on About tab for the current user', () => {
    const { fixture } = setupTestBed();
    const compiled = fixture.nativeElement as HTMLElement;

    (compiled.querySelector('#profile-tab-about') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(compiled.querySelector('#profile-panel-about')?.textContent).toContain('alice@example.com');
  });

  it('validates edit profile fields before calling the API and supports cancel', () => {
    const { fixture, authServiceSpy } = setupTestBed({ queryParams: { edit: '1' } });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('form.edit-form')).not.toBeNull();

    fixture.componentInstance.displayName = '   ';
    fixture.componentInstance.saveProfile();
    fixture.detectChanges();
    expect(authServiceSpy.updateProfile).not.toHaveBeenCalled();
    expect(compiled.querySelector('.error-banner')?.textContent).toContain('Display name is required.');

    fixture.componentInstance.displayName = 'Alice';
    fixture.componentInstance.coverUrl = 'javascript:alert(1)';
    fixture.componentInstance.saveProfile();
    fixture.detectChanges();
    expect(authServiceSpy.updateProfile).not.toHaveBeenCalled();
    expect(compiled.querySelector('.error-banner')?.textContent).toContain('Cover image URL');

    fixture.componentInstance.cancelEdit();
    fixture.detectChanges();
    expect(compiled.querySelector('form.edit-form')).toBeNull();
  });

  it('shows timeline error banner with retry recovery and supports cursor pagination', () => {
    const { fixture, postServiceSpy } = setupTestBed({ feedError: true });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.profile-timeline-col .error-banner')?.textContent).toContain(
      'Unable to load timeline posts'
    );

    postServiceSpy.getFeed.mockReturnValueOnce(
      of({
        posts: [
          {
            id: 'post-long',
            authorId: ownerUser.id,
            authorUsername: 'alice',
            authorDisplayName: 'Alice',
            content: 'A'.repeat(180),
            createdAtUtc: '2026-01-03T00:00:00Z',
            updatedAtUtc: '2026-01-03T00:00:00Z',
            isEdited: true,
            commentCount: 0,
            likeCount: 0,
            isLikedByCurrentUser: false,
            audience: 'Friends' as const
          }
        ],
        totalCount: 2,
        nextCursor: 'cursor-1',
        hasMore: true
      })
    );

    const retryBtn = compiled.querySelector('.profile-timeline-col .error-banner button') as HTMLButtonElement;
    retryBtn.click();
    fixture.detectChanges();

    expect(compiled.querySelector('.timeline-post .post-content')?.textContent).toContain('A'.repeat(180));
    expect(compiled.textContent).toContain('Load more posts');
  });

  it('hides edit, friend, and engagement controls for guest viewers', () => {
    const { fixture } = setupTestBed({ routeId: otherUser.id, authenticated: false });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('form.edit-form')).toBeNull();
    expect(compiled.querySelector('.friend-btn-primary')).toBeNull();
    expect(compiled.querySelector('.timeline-post .actions')).toBeNull();
    expect(compiled.querySelector('h1')?.textContent).toContain('Bob');
  });

  it('quotes and validates cover URLs safely for CSS backgroundImage', () => {
    const { fixture } = setupTestBed();
    const component = fixture.componentInstance;
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.cover-banner.has-cover')).not.toBeNull();
    expect(component.getSafeCoverBackground('https://example.com/my cover (1).png')).toBe(
      'url("https://example.com/my%20cover%20(1).png")'
    );
    expect(component.getSafeCoverBackground('http://example.com/banner.jpg')).toBe(
      'url("http://example.com/banner.jpg")'
    );
    expect(component.getSafeCoverBackground('javascript:alert(1)')).toBeNull();
    expect(component.getSafeCoverBackground('not-a-url')).toBeNull();
    expect(component.getSafeCoverBackground(null)).toBeNull();
  });

  it('toggles like state and updates aria-pressed on timeline posts', () => {
    const { fixture, postServiceSpy } = setupTestBed();
    const compiled = fixture.nativeElement as HTMLElement;

    const likeBtn = compiled.querySelector('.timeline-post .actions button') as HTMLButtonElement;
    expect(likeBtn.getAttribute('aria-pressed')).toBe('false');
    expect(likeBtn.textContent).toContain('Like');

    likeBtn.click();
    fixture.detectChanges();

    expect(postServiceSpy.likePost).toHaveBeenCalledWith('post-1');
    expect(likeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(likeBtn.textContent).toContain('Liked');
    expect(compiled.querySelector('.timeline-post .stats')?.textContent).toContain('3 likes');

    likeBtn.click();
    fixture.detectChanges();

    expect(postServiceSpy.unlikePost).toHaveBeenCalledWith('post-1');
    expect(likeBtn.getAttribute('aria-pressed')).toBe('false');
    expect(likeBtn.textContent).toContain('Like');
    expect(compiled.querySelector('.timeline-post .stats')?.textContent).toContain('1 like');
  });

  it('sets aria-invalid and aria-describedby on invalid edit profile fields', () => {
    const { fixture } = setupTestBed({ queryParams: { edit: '1' } });
    const compiled = fixture.nativeElement as HTMLElement;

    const nameInput = compiled.querySelector('#profile-display-name') as HTMLInputElement;
    const avatarInput = compiled.querySelector('#profile-avatar-url') as HTMLInputElement;
    const coverInput = compiled.querySelector('#profile-cover-url') as HTMLInputElement;

    fixture.componentInstance.displayName = '   ';
    fixture.componentInstance.saveProfile();
    fixture.detectChanges();
    expect(nameInput.getAttribute('aria-invalid')).toBe('true');
    expect(nameInput.getAttribute('aria-describedby')).toBe('profile-edit-error');
    expect(avatarInput.getAttribute('aria-invalid')).toBeNull();

    fixture.componentInstance.displayName = 'Alice';
    fixture.componentInstance.avatarUrl = 'javascript:alert(1)';
    fixture.componentInstance.saveProfile();
    fixture.detectChanges();
    expect(avatarInput.getAttribute('aria-invalid')).toBe('true');
    expect(avatarInput.getAttribute('aria-describedby')).toBe('profile-edit-error');
    expect(nameInput.getAttribute('aria-invalid')).toBeNull();

    fixture.componentInstance.avatarUrl = '';
    fixture.componentInstance.coverUrl = 'ftp://invalid.example.com/cover.png';
    fixture.componentInstance.saveProfile();
    fixture.detectChanges();
    expect(coverInput.getAttribute('aria-invalid')).toBe('true');
    expect(coverInput.getAttribute('aria-describedby')).toBe('profile-edit-error');

    fixture.componentInstance.cancelEdit();
    fixture.detectChanges();
    expect(fixture.componentInstance.invalidField()).toBeNull();
  });

  it('keeps loaded timeline posts on loadMore failure, retries inline, and deduplicates cursor pages', () => {
    const initialFeed: FeedResponse = {
      posts: [
        {
          id: 'post-1',
          authorId: ownerUser.id,
          authorUsername: 'alice',
          authorDisplayName: 'Alice',
          content: 'First page post',
          createdAtUtc: '2026-01-03T00:00:00Z',
          updatedAtUtc: '2026-01-03T00:00:00Z',
          isEdited: false,
          commentCount: 0,
          likeCount: 1,
          isLikedByCurrentUser: false,
          audience: 'Public'
        }
      ],
      totalCount: 2,
      nextCursor: 'cursor-1',
      hasMore: true
    };
    const { fixture, postServiceSpy } = setupTestBed({ feedResponse: initialFeed });
    const compiled = fixture.nativeElement as HTMLElement;

    postServiceSpy.getFeed.mockReturnValueOnce(throwError(() => new Error('Timeout')));
    const loadMoreBtn = Array.from(compiled.querySelectorAll('.pagination-row button')).find((b) =>
      b.textContent?.includes('Load more posts')
    ) as HTMLButtonElement;
    loadMoreBtn.click();
    fixture.detectChanges();

    expect(compiled.querySelectorAll('.timeline-post').length).toBe(1);
    expect(compiled.querySelector('.timeline-post .post-content')?.textContent).toContain('First page post');
    expect(compiled.querySelector('.load-more-error')?.textContent).toContain(
      'Unable to load more posts right now.'
    );

    postServiceSpy.getFeed.mockReturnValueOnce(
      of({
        posts: [
          initialFeed.posts[0],
          {
            ...initialFeed.posts[0],
            id: 'post-2',
            content: 'Second page post'
          }
        ],
        totalCount: 2,
        nextCursor: null,
        hasMore: false
      })
    );

    const retryBtn = compiled.querySelector('.load-more-error button') as HTMLButtonElement;
    retryBtn.click();
    fixture.detectChanges();

    expect(compiled.querySelectorAll('.timeline-post').length).toBe(2);
    expect(compiled.querySelector('.load-more-error')).toBeNull();
    expect(compiled.textContent).toContain('Second page post');
  });

  it('preserves in-progress edits when loadMe refreshes the current user', () => {
    const loadMe$ = new Subject<UserProfile>();
    const authServiceSpy = {
      loadMe: vi.fn(() => loadMe$.asObservable()),
      getUserProfile: vi.fn(() => of(otherUser)),
      updateProfile: vi.fn(() => of(ownerUser)),
      logout: vi.fn(),
      isAuthenticated: vi.fn(() => true),
      currentUser: (() => ownerUser) as unknown as AuthService['currentUser']
    };
    const postServiceSpy = {
      getFeed: vi.fn(() => of({ posts: [], totalCount: 0 }))
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authServiceSpy },
        { provide: FriendService, useValue: { getStatus: vi.fn(() => of({ status: 'None' })) } },
        { provide: PostService, useValue: postServiceSpy },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({})),
            queryParamMap: of(convertToParamMap({ edit: '1' }))
          }
        }
      ]
    });

    const fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.displayName).toBe('Alice');
    fixture.componentInstance.displayName = 'Alice Draft';

    loadMe$.next(ownerUser);
    fixture.detectChanges();

    expect(fixture.componentInstance.displayName).toBe('Alice Draft');
  });

  it('keeps session on transient loadMe error and logs out on 401', () => {
    const makeHarness = (status: number) => {
      const authServiceSpy = {
        loadMe: vi.fn(() => throwError(() => ({ status }))),
        getUserProfile: vi.fn(() => of(otherUser)),
        updateProfile: vi.fn(() => of(ownerUser)),
        logout: vi.fn(),
        isAuthenticated: vi.fn(() => true),
        currentUser: (() => ownerUser) as unknown as AuthService['currentUser']
      };
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [ProfileComponent],
        providers: [
          provideRouter([]),
          { provide: AuthService, useValue: authServiceSpy },
          { provide: FriendService, useValue: { getStatus: vi.fn(() => of({ status: 'None' })) } },
          { provide: PostService, useValue: { getFeed: vi.fn(() => of({ posts: [], totalCount: 0 })) } },
          { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({})) } }
        ]
      });
      const router = TestBed.inject(Router);
      const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      const fixture = TestBed.createComponent(ProfileComponent);
      fixture.detectChanges();
      return { fixture, authServiceSpy, navigateSpy };
    };

    const transient = makeHarness(500);
    expect(transient.authServiceSpy.logout).not.toHaveBeenCalled();
    expect(transient.navigateSpy).not.toHaveBeenCalled();
    expect((transient.fixture.nativeElement as HTMLElement).querySelector('.error-banner')?.textContent).toContain(
      'Unable to refresh profile details right now.'
    );

    const unauth = makeHarness(401);
    expect(unauth.authServiceSpy.logout).toHaveBeenCalledTimes(1);
    expect(unauth.navigateSpy).toHaveBeenCalledWith(['/login']);
  });

  it('renders safe owner avatar URL on timeline posts and rejects unsafe URL schemes', () => {
    const { fixture } = setupTestBed();
    const component = fixture.componentInstance;
    const compiled = fixture.nativeElement as HTMLElement;

    const timelineAvatarImg = compiled.querySelector('.timeline-post app-avatar img') as HTMLImageElement | null;
    expect(timelineAvatarImg?.getAttribute('src')).toBe('https://example.com/alice.png');
    expect(component.getSafeAvatarUrl('javascript:alert(1)')).toBeNull();
    expect(component.getSafeAvatarUrl('https://example.com/a.png')).toBe('https://example.com/a.png');
  });

  it('ignores stale profile and friend status responses when switching routes quickly', () => {
    const carolUser: UserProfile = {
      ...otherUser,
      id: '33333333-3333-3333-3333-333333333333',
      username: 'carol',
      displayName: 'Carol'
    };
    const paramMap$ = new BehaviorSubject(convertToParamMap({ id: otherUser.id }));
    const bobProfile$ = new Subject<UserProfile>();
    const carolProfile$ = new Subject<UserProfile>();
    const bobStatus$ = new Subject<{ status: 'None' }>();
    const carolStatus$ = new Subject<{ status: 'Accepted' }>();

    const authServiceSpy = {
      loadMe: vi.fn(() => of(ownerUser)),
      getUserProfile: vi.fn((id: string) =>
        id === otherUser.id ? bobProfile$.asObservable() : carolProfile$.asObservable()
      ),
      updateProfile: vi.fn(() => of(ownerUser)),
      logout: vi.fn(),
      isAuthenticated: vi.fn(() => true),
      currentUser: (() => ownerUser) as unknown as AuthService['currentUser']
    };
    const friendServiceSpy = {
      getStatus: vi.fn((id: string) =>
        id === otherUser.id ? bobStatus$.asObservable() : carolStatus$.asObservable()
      )
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authServiceSpy },
        { provide: FriendService, useValue: friendServiceSpy },
        { provide: PostService, useValue: { getFeed: vi.fn(() => of({ posts: [], totalCount: 0 })) } },
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } }
      ]
    });

    const fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();

    paramMap$.next(convertToParamMap({ id: carolUser.id }));
    fixture.detectChanges();

    carolProfile$.next(carolUser);
    carolStatus$.next({ status: 'Accepted' });
    bobProfile$.next(otherUser);
    bobStatus$.next({ status: 'None' });
    fixture.detectChanges();

    expect(fixture.componentInstance.profileUser()?.id).toBe(carolUser.id);
    expect(fixture.componentInstance.friendshipStatus()).toBe('Accepted');
    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent).toContain('Carol');
  });

  it('closes editor when edit query param is removed and blocks edit mode for guests', () => {
    const queryParamMap$ = new BehaviorSubject(convertToParamMap({ edit: '1' }));
    const authServiceSpy = {
      loadMe: vi.fn(() => of(ownerUser)),
      getUserProfile: vi.fn(() => of(otherUser)),
      updateProfile: vi.fn(() => of(ownerUser)),
      logout: vi.fn(),
      isAuthenticated: vi.fn(() => true),
      currentUser: (() => ownerUser) as unknown as AuthService['currentUser']
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authServiceSpy },
        { provide: FriendService, useValue: { getStatus: vi.fn(() => of({ status: 'None' })) } },
        { provide: PostService, useValue: { getFeed: vi.fn(() => of({ posts: [], totalCount: 0 })) } },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({})),
            queryParamMap: queryParamMap$.asObservable()
          }
        }
      ]
    });

    const fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.editing()).toBe(true);

    queryParamMap$.next(convertToParamMap({}));
    fixture.detectChanges();
    expect(fixture.componentInstance.editing()).toBe(false);

    const guestSetup = setupTestBed({ routeId: null, queryParams: { edit: '1' }, authenticated: false });
    expect(guestSetup.fixture.componentInstance.editing()).toBe(false);
    expect((guestSetup.fixture.nativeElement as HTMLElement).querySelector('form.edit-form')).toBeNull();
  });

  it('focuses invalid edit fields, navigates to feed post fragment on Comment, and supports Home/End tab keys', () => {
    const { fixture } = setupTestBed({ queryParams: { edit: '1' } });
    const compiled = fixture.nativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture.componentInstance.displayName = '   ';
    fixture.componentInstance.saveProfile();
    fixture.detectChanges();
    expect(document.activeElement?.id).toBe('profile-display-name');

    fixture.componentInstance.displayName = 'Alice';
    fixture.componentInstance.avatarUrl = 'javascript:alert(1)';
    fixture.componentInstance.saveProfile();
    fixture.detectChanges();
    expect(document.activeElement?.id).toBe('profile-avatar-url');

    fixture.componentInstance.avatarUrl = '';
    fixture.componentInstance.coverUrl = 'ftp://example.com/cover.png';
    fixture.componentInstance.saveProfile();
    fixture.detectChanges();
    expect(document.activeElement?.id).toBe('profile-cover-url');

    const commentBtn = Array.from(compiled.querySelectorAll('.timeline-post .actions button')).find((b) =>
      b.textContent?.includes('Comment')
    ) as HTMLButtonElement;
    commentBtn.click();
    expect(navigateSpy).toHaveBeenCalledWith(['/feed'], { fragment: 'post-post-1' });

    const postsTab = compiled.querySelector('#profile-tab-posts') as HTMLButtonElement;
    const aboutTab = compiled.querySelector('#profile-tab-about') as HTMLButtonElement;
    postsTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    fixture.detectChanges();
    expect(aboutTab.getAttribute('aria-selected')).toBe('true');

    aboutTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }));
    fixture.detectChanges();
    expect(postsTab.getAttribute('aria-selected')).toBe('true');
  });

  it('prevents duplicate or unauthorized friendship mutations and ignores stale like responses', () => {
    const ownSetup = setupTestBed();
    ownSetup.fixture.componentInstance.sendFriendRequest(ownerUser.id);
    ownSetup.fixture.componentInstance.acceptFriendRequest(ownerUser.id);
    ownSetup.fixture.componentInstance.rejectFriendRequest(ownerUser.id);
    ownSetup.fixture.componentInstance.cancelFriendRequest(ownerUser.id);
    ownSetup.fixture.componentInstance.unfriendUser(ownerUser.id);
    expect(ownSetup.friendServiceSpy.sendRequest).not.toHaveBeenCalled();
    expect(ownSetup.friendServiceSpy.acceptRequest).not.toHaveBeenCalled();
    expect(ownSetup.friendServiceSpy.rejectRequest).not.toHaveBeenCalled();
    expect(ownSetup.friendServiceSpy.cancelRequest).not.toHaveBeenCalled();
    expect(ownSetup.friendServiceSpy.unfriend).not.toHaveBeenCalled();

    const otherSetup = setupTestBed({ routeId: otherUser.id });
    otherSetup.fixture.componentInstance.friendBusy.set(true);
    otherSetup.fixture.componentInstance.sendFriendRequest(otherUser.id);
    expect(otherSetup.friendServiceSpy.sendRequest).not.toHaveBeenCalled();

    const paramMap$ = new BehaviorSubject(convertToParamMap({ id: otherUser.id }));
    const like$ = new Subject<{ postId: string; likeCount: number; isLikedByCurrentUser: boolean }>();
    const bobPost = {
      id: 'post-bob',
      authorId: otherUser.id,
      authorUsername: 'bob',
      authorDisplayName: 'Bob',
      content: 'Bob post',
      createdAtUtc: '2026-01-02T00:00:00Z',
      updatedAtUtc: '2026-01-02T00:00:00Z',
      isEdited: false,
      commentCount: 0,
      likeCount: 0,
      isLikedByCurrentUser: false,
      audience: 'Public' as const
    };
    const authServiceSpy = {
      loadMe: vi.fn(() => of(ownerUser)),
      getUserProfile: vi.fn((id: string) => of(id === otherUser.id ? otherUser : ownerUser)),
      updateProfile: vi.fn(() => of(ownerUser)),
      logout: vi.fn(),
      isAuthenticated: vi.fn(() => true),
      currentUser: (() => ownerUser) as unknown as AuthService['currentUser']
    };
    const postServiceSpy = {
      getFeed: vi.fn((_l: number, _o: number, authorId?: string) =>
        of({ posts: authorId === otherUser.id ? [bobPost] : [], totalCount: authorId === otherUser.id ? 1 : 0 })
      ),
      likePost: vi.fn(() => like$.asObservable())
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authServiceSpy },
        { provide: FriendService, useValue: { getStatus: vi.fn(() => of({ status: 'None' })) } },
        { provide: PostService, useValue: postServiceSpy },
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } }
      ]
    });
    const fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();

    fixture.componentInstance.toggleTimelineLike(bobPost);
    paramMap$.next(convertToParamMap({}));
    fixture.detectChanges();

    like$.error(new Error('stale error'));
    fixture.detectChanges();

    expect(fixture.componentInstance.errorMessage()).toBeNull();
  });
});
