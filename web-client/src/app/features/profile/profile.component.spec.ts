import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ProfileComponent } from './profile.component';
import { AuthService } from '../../core/services/auth.service';
import { FriendService } from '../../core/services/friend.service';
import { PostService } from '../../core/services/post.service';
import { UserProfile } from '../../core/models/auth.models';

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

  function setupTestBed(routeId: string | null) {
    const authServiceSpy = {
      loadMe: vi.fn(() => of(ownerUser)),
      getUserProfile: vi.fn(() => of(otherUser)),
      updateProfile: vi.fn(() => of(ownerUser)),
      logout: vi.fn(),
      isAuthenticated: vi.fn(() => true),
      currentUser: (() => ownerUser) as unknown as AuthService['currentUser']
    };

    const friendServiceSpy = {
      getStatus: vi.fn(() => of({ status: 'None' })),
      sendRequest: vi.fn(() => of({ status: 'PendingOutgoing' })),
      acceptRequest: vi.fn(() => of({ status: 'Accepted' })),
      rejectRequest: vi.fn(() => of({ status: 'None' })),
      cancelRequest: vi.fn(() => of({ status: 'None' })),
      unfriend: vi.fn(() => of({ status: 'None' }))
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
            paramMap: of(convertToParamMap(routeId ? { id: routeId } : {}))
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

  it('hides edit form, loads target user timeline, and sends friend request on another user profile', () => {
    const { fixture, authServiceSpy, friendServiceSpy, postServiceSpy } = setupTestBed(otherUser.id);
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
