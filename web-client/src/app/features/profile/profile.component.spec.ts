import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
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
});
