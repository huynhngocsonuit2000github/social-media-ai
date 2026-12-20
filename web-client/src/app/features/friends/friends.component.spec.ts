import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { FriendUserResponse } from '../../core/models/friend.models';
import { FriendService } from '../../core/services/friend.service';
import { FriendsComponent } from './friends.component';

describe('FriendsComponent', () => {
  const incomingUser: FriendUserResponse = {
    friendshipId: 'f-in',
    userId: 'u-in',
    username: 'charlie',
    displayName: 'Charlie Park',
    avatarUrl: null,
    status: 'PendingIncoming',
    createdAtUtc: '2026-01-01T00:00:00Z'
  };

  const outgoingUser: FriendUserResponse = {
    friendshipId: 'f-out',
    userId: 'u-out',
    username: 'dana',
    displayName: 'Dana Lee',
    avatarUrl: null,
    status: 'PendingOutgoing',
    createdAtUtc: '2026-01-01T00:00:00Z'
  };

  const acceptedFriend: FriendUserResponse = {
    friendshipId: 'f-acc',
    userId: 'u-acc',
    username: 'evan',
    displayName: 'Evan Chen',
    avatarUrl: null,
    status: 'Accepted',
    createdAtUtc: '2026-01-01T00:00:00Z',
    acceptedAtUtc: '2026-01-02T00:00:00Z'
  };

  function setup(failLoad = false) {
    const friendServiceSpy = {
      getFriends: vi.fn(() =>
        failLoad
          ? throwError(() => new Error('Network error'))
          : of({ friends: [acceptedFriend], totalCount: 1 })
      ),
      getPendingRequests: vi.fn(() =>
        of({
          incoming: [incomingUser],
          outgoing: [outgoingUser],
          incomingCount: 1,
          outgoingCount: 1
        })
      ),
      acceptRequest: vi.fn(() => of({ targetUserId: 'u-in', status: 'Accepted' })),
      rejectRequest: vi.fn(() => of({ targetUserId: 'u-in', status: 'None' })),
      cancelRequest: vi.fn(() => of({ targetUserId: 'u-out', status: 'None' })),
      unfriend: vi.fn(() => of({ targetUserId: 'u-acc', status: 'None' }))
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FriendsComponent],
      providers: [
        provideRouter([]),
        { provide: FriendService, useValue: friendServiceSpy }
      ]
    });

    const fixture: ComponentFixture<FriendsComponent> = TestBed.createComponent(FriendsComponent);
    fixture.detectChanges();
    return { fixture, friendServiceSpy };
  }

  it('renders incoming requests, sent requests, and accepted friends sections with count pills', () => {
    const { fixture } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    const incomingSection = compiled.querySelector('section[aria-label="Incoming friend requests"]');
    const outgoingSection = compiled.querySelector('section[aria-label="Outgoing friend requests"]');
    const acceptedSection = compiled.querySelector('section[aria-label="Accepted friends"]');

    expect(incomingSection?.textContent).toContain('Charlie Park');
    expect(incomingSection?.querySelector('.pill')?.textContent?.trim()).toBe('1 pending');
    expect(outgoingSection?.textContent).toContain('Dana Lee');
    expect(outgoingSection?.querySelector('.pill')?.textContent?.trim()).toBe('1 pending');
    expect(acceptedSection?.textContent).toContain('Evan Chen');
    expect(acceptedSection?.querySelector('.pill')?.textContent?.trim()).toBe('1 friend');
  });

  it('invokes accept, reject, cancel, and unfriend actions via FriendService', () => {
    const { fixture, friendServiceSpy } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    const findBtn = (label: string) =>
      Array.from(compiled.querySelectorAll('button')).find((b) => b.textContent?.trim() === label) as HTMLButtonElement;

    findBtn('Accept').click();
    expect(friendServiceSpy.acceptRequest).toHaveBeenCalledWith('u-in');

    findBtn('Reject').click();
    expect(friendServiceSpy.rejectRequest).toHaveBeenCalledWith('u-in');

    findBtn('Cancel Request').click();
    expect(friendServiceSpy.cancelRequest).toHaveBeenCalledWith('u-out');

    findBtn('Unfriend').click();
    expect(friendServiceSpy.unfriend).toHaveBeenCalledWith('u-acc');
  });

  it('renders styled ghost unfriend button and descriptive aria-labels for actions', () => {
    const { fixture } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    const unfriendBtn = compiled.querySelector('button.unfriend-btn') as HTMLButtonElement | null;
    expect(unfriendBtn?.classList.contains('ghost')).toBe(true);
    expect(unfriendBtn?.getAttribute('aria-label')).toBe('Unfriend Evan Chen');

    const acceptBtn = Array.from(compiled.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Accept'
    );
    const rejectBtn = Array.from(compiled.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Reject'
    );
    const cancelBtn = Array.from(compiled.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Cancel Request'
    );

    expect(acceptBtn?.getAttribute('aria-label')).toBe('Accept friend request from Charlie Park');
    expect(rejectBtn?.getAttribute('aria-label')).toBe('Reject friend request from Charlie Park');
    expect(cancelBtn?.getAttribute('aria-label')).toBe('Cancel friend request to Dana Lee');
  });

  it('shows status confirmation banner after accepting a friend request', () => {
    const { fixture } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    const acceptBtn = Array.from(compiled.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Accept'
    ) as HTMLButtonElement;
    acceptBtn.click();
    fixture.detectChanges();

    expect(compiled.querySelector('[role="status"]')?.textContent).toContain('Friend request accepted.');
  });

  it('shows permission error when acceptRequest returns 403 and clears busy state', () => {
    const { fixture, friendServiceSpy } = setup();
    friendServiceSpy.acceptRequest.mockReturnValueOnce(
      throwError(() => ({ status: 403, error: { message: 'Only the recipient of a friend request can accept it.' } }))
    );

    fixture.componentInstance.accept('u-in');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.busyUserId()).toBeNull();
    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain(
      'Only the recipient of a friend request can accept it.'
    );
  });

  it('shows not-found error when cancelling a stale outgoing request returns 404', () => {
    const { fixture, friendServiceSpy } = setup();
    friendServiceSpy.cancelRequest.mockReturnValueOnce(throwError(() => ({ status: 404 })));

    fixture.componentInstance.cancel('u-out');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.busyUserId()).toBeNull();
    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain(
      'This friend request is no longer available.'
    );
  });

  it('guards against duplicate action submission while busyUserId matches target', () => {
    const { fixture, friendServiceSpy } = setup();
    fixture.componentInstance.busyUserId.set('u-in');

    fixture.componentInstance.accept('u-in');
    expect(friendServiceSpy.acceptRequest).not.toHaveBeenCalled();
  });

  it('displays an alert banner when loading friends fails', () => {
    const { fixture } = setup(true);
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('Unable to load friends.');
  });

  it('renders empty states and discovery link when there are no incoming, outgoing, or accepted friends', () => {
    const friendServiceSpy = {
      getFriends: vi.fn(() => of({ friends: [], totalCount: 0 })),
      getPendingRequests: vi.fn(() =>
        of({
          incoming: [],
          outgoing: [],
          incomingCount: 0,
          outgoingCount: 0
        })
      ),
      acceptRequest: vi.fn(),
      rejectRequest: vi.fn(),
      cancelRequest: vi.fn(),
      unfriend: vi.fn()
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FriendsComponent],
      providers: [
        provideRouter([]),
        { provide: FriendService, useValue: friendServiceSpy }
      ]
    });

    const fixture = TestBed.createComponent(FriendsComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('section[aria-label="Incoming friend requests"]')?.textContent).toContain(
      'No incoming friend requests.'
    );
    const acceptedSection = compiled.querySelector('section[aria-label="Accepted friends"]');
    expect(acceptedSection?.textContent).toContain('You have not added any friends yet.');
    expect(acceptedSection?.querySelector('a[href="/search"]')?.textContent).toContain('Discover people in Search');
    expect(compiled.querySelector('section[aria-label="Outgoing friend requests"]')?.textContent).toContain(
      'No pending sent requests.'
    );
  });

  it('displays session expired message when loading friends returns 401', () => {
    const friendServiceSpy = {
      getFriends: vi.fn(() => throwError(() => ({ status: 401 }))),
      getPendingRequests: vi.fn(),
      acceptRequest: vi.fn(),
      rejectRequest: vi.fn(),
      cancelRequest: vi.fn(),
      unfriend: vi.fn()
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FriendsComponent],
      providers: [
        provideRouter([]),
        { provide: FriendService, useValue: friendServiceSpy }
      ]
    });

    const fixture = TestBed.createComponent(FriendsComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain(
      'Your session expired. Sign in again to view friends.'
    );
  });

  it('displays session expired message when loading pending requests returns 401', () => {
    const friendServiceSpy = {
      getFriends: vi.fn(() => of({ friends: [], totalCount: 0 })),
      getPendingRequests: vi.fn(() => throwError(() => ({ status: 401 }))),
      acceptRequest: vi.fn(),
      rejectRequest: vi.fn(),
      cancelRequest: vi.fn(),
      unfriend: vi.fn()
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FriendsComponent],
      providers: [
        provideRouter([]),
        { provide: FriendService, useValue: friendServiceSpy }
      ]
    });

    const fixture = TestBed.createComponent(FriendsComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain(
      'Your session expired. Sign in again to view friends.'
    );
  });

  it('provides distinct accessible labels on friend card profile links', () => {
    const { fixture } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    const viewProfileLink = compiled.querySelector('a.btn-link') as HTMLAnchorElement | null;
    expect(viewProfileLink?.getAttribute('aria-label')).toBe('View Evan Chen profile');
  });
});
