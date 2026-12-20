import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ProfileComponent } from './profile.component';
import { AuthService } from '../../core/services/auth.service';
import { FriendService } from '../../core/services/friend.service';
import { PostService } from '../../core/services/post.service';
import { UserProfile } from '../../core/models/auth.models';
import { FriendshipStatus } from '../../core/models/friend.models';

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

  function setupTestBed(
    routeId: string | null,
    options?: {
      authenticated?: boolean;
      friendshipStatus?: FriendshipStatus;
      editQuery?: boolean;
    }
  ) {
    const authenticated = options?.authenticated ?? true;
    const initialStatus: FriendshipStatus = options?.friendshipStatus ?? 'None';

    const authServiceSpy = {
      loadMe: vi.fn(() => of(ownerUser)),
      getUserProfile: vi.fn(() => of(otherUser)),
      updateProfile: vi.fn(() => of(ownerUser)),
      logout: vi.fn(),
      isAuthenticated: vi.fn(() => authenticated),
      currentUser: (() => (authenticated ? ownerUser : null)) as unknown as AuthService['currentUser']
    };

    const friendServiceSpy = {
      getStatus: vi.fn(() => of({ targetUserId: otherUser.id, status: initialStatus })),
      sendRequest: vi.fn(() => of({ targetUserId: otherUser.id, status: 'PendingOutgoing' as FriendshipStatus })),
      acceptRequest: vi.fn(() => of({ targetUserId: otherUser.id, status: 'Accepted' as FriendshipStatus })),
      rejectRequest: vi.fn(() => of({ targetUserId: otherUser.id, status: 'None' as FriendshipStatus })),
      cancelRequest: vi.fn(() => of({ targetUserId: otherUser.id, status: 'None' as FriendshipStatus })),
      unfriend: vi.fn(() => of({ targetUserId: otherUser.id, status: 'None' as FriendshipStatus }))
    };

    const postServiceSpy = {
      getFeed: vi.fn(() =>
        of({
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
        })
      )
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authServiceSpy },
        { provide: FriendService, useValue: friendServiceSpy },
        { provide: PostService, useValue: postServiceSpy },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap(routeId ? { id: routeId } : {})),
            queryParamMap: options?.editQuery ? of(convertToParamMap({ edit: '1' })) : undefined
          }
        }
      ]
    });

    const fixture: ComponentFixture<ProfileComponent> = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    return { fixture, authServiceSpy, friendServiceSpy, postServiceSpy };
  }

  it('shows edit form when toggled, shared avatar, and timeline for own profile', () => {
    const { fixture, authServiceSpy, postServiceSpy } = setupTestBed(null);
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('app-avatar')).not.toBeNull();
    expect(compiled.querySelector('.timeline-post')?.textContent).toContain('Timeline post');
    expect(postServiceSpy.getFeed).toHaveBeenCalledTimes(1);
    expect(postServiceSpy.getFeed).toHaveBeenCalledWith(50, 0, ownerUser.id);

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

  it('validates edit form fields and cancels cleanly without saving', () => {
    const { fixture, authServiceSpy } = setupTestBed(null, { editQuery: true });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('form.edit-form')).not.toBeNull();

    fixture.componentInstance.displayName = '   ';
    fixture.componentInstance.saveProfile();
    fixture.detectChanges();
    expect(authServiceSpy.updateProfile).not.toHaveBeenCalled();
    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('Display name is required.');

    fixture.componentInstance.displayName = 'Alice Updated';
    fixture.componentInstance.coverUrl = 'javascript:alert(1)';
    fixture.componentInstance.saveProfile();
    fixture.detectChanges();
    expect(authServiceSpy.updateProfile).not.toHaveBeenCalled();
    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain(
      'Cover image URL must start with http:// or https://.'
    );

    const cancelBtn = Array.from(compiled.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Cancel'
    ) as HTMLButtonElement;
    cancelBtn.click();
    fixture.detectChanges();
    expect(compiled.querySelector('form.edit-form')).toBeNull();
    expect(fixture.componentInstance.displayName).toBe('Alice');
  });

  it('hides edit form, loads target user timeline, and sends friend request on another user profile', () => {
    const { fixture, authServiceSpy, friendServiceSpy, postServiceSpy } = setupTestBed(otherUser.id, {
      editQuery: true
    });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(authServiceSpy.getUserProfile).toHaveBeenCalledWith(otherUser.id);
    expect(compiled.querySelector('form.edit-form')).toBeNull();
    expect(compiled.querySelector('h1')?.textContent).toContain('Bob');
    expect(postServiceSpy.getFeed).toHaveBeenCalledWith(50, 0, otherUser.id);

    const addBtn = compiled.querySelector('.friend-btn-primary') as HTMLButtonElement;
    expect(addBtn.textContent).toContain('Add Friend');
    addBtn.click();
    fixture.detectChanges();

    expect(friendServiceSpy.sendRequest).toHaveBeenCalledWith(otherUser.id);
    expect(compiled.textContent).toContain('Cancel Request');
  });

  it('renders Accept/Reject controls for incoming request and handles permission errors visibly', () => {
    const { fixture, friendServiceSpy } = setupTestBed(otherUser.id, { friendshipStatus: 'PendingIncoming' });
    const compiled = fixture.nativeElement as HTMLElement;

    const acceptBtn = Array.from(compiled.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Accept'
    ) as HTMLButtonElement;
    const rejectBtn = Array.from(compiled.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Reject'
    ) as HTMLButtonElement;

    expect(acceptBtn).toBeTruthy();
    expect(rejectBtn).toBeTruthy();

    friendServiceSpy.acceptRequest.mockReturnValueOnce(
      throwError(() => ({ status: 403, error: { message: 'Only the recipient can accept.' } }))
    );
    acceptBtn.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.friendBusy()).toBe(false);
    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('Only the recipient can accept.');
  });

  it('renders Unfriend ghost button when friendship is Accepted', () => {
    const { fixture, friendServiceSpy } = setupTestBed(otherUser.id, { friendshipStatus: 'Accepted' });
    const compiled = fixture.nativeElement as HTMLElement;

    const unfriendBtn = compiled.querySelector('button.unfriend-btn') as HTMLButtonElement | null;
    expect(unfriendBtn?.classList.contains('ghost')).toBe(true);
    expect(unfriendBtn?.textContent?.trim()).toBe('Unfriend');

    unfriendBtn?.click();
    fixture.detectChanges();
    expect(friendServiceSpy.unfriend).toHaveBeenCalledWith(otherUser.id);
    expect(compiled.textContent).toContain('Add Friend');
  });

  it('hides edit and friend action controls for unauthenticated guests viewing another profile', () => {
    const { fixture, friendServiceSpy } = setupTestBed(otherUser.id, { authenticated: false });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(friendServiceSpy.getStatus).not.toHaveBeenCalled();
    expect(compiled.querySelector('form.edit-form')).toBeNull();
    expect(compiled.querySelector('.profile-friend-actions')).toBeNull();
    expect(compiled.textContent).not.toContain('Edit profile');
    expect(compiled.textContent).not.toContain('Add Friend');
  });

  it('switches between Posts and About tabpanels with updated aria-selected', () => {
    const { fixture } = setupTestBed(null);
    const compiled = fixture.nativeElement as HTMLElement;

    const postsTab = compiled.querySelector('#profile-tab-posts') as HTMLButtonElement;
    const aboutTab = compiled.querySelector('#profile-tab-about') as HTMLButtonElement;

    expect(postsTab.getAttribute('aria-selected')).toBe('true');
    expect(compiled.querySelector('#profile-panel-posts[role="tabpanel"]')).not.toBeNull();

    aboutTab.click();
    fixture.detectChanges();

    expect(aboutTab.getAttribute('aria-selected')).toBe('true');
    expect(postsTab.getAttribute('aria-selected')).toBe('false');
    const aboutPanel = compiled.querySelector('#profile-panel-about[role="tabpanel"]');
    expect(aboutPanel?.textContent).toContain('@alice');
    expect(aboutPanel?.textContent).toContain('Hello world');
  });

  it('quotes and validates cover URLs safely for CSS backgroundImage', () => {
    const { fixture } = setupTestBed(null);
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
});
