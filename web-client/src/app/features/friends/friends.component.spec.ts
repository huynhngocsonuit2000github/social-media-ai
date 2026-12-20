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

  it('renders incoming requests, sent requests, and accepted friends sections', () => {
    const { fixture } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('section[aria-label="Incoming friend requests"]')?.textContent).toContain('Charlie Park');
    expect(compiled.querySelector('section[aria-label="Outgoing friend requests"]')?.textContent).toContain('Dana Lee');
    expect(compiled.querySelector('section[aria-label="Accepted friends"]')?.textContent).toContain('Evan Chen');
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

  it('displays an alert banner when loading friends fails', () => {
    const { fixture } = setup(true);
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('Unable to load friends.');
  });

  it('renders empty states when there are no incoming, outgoing, or accepted friends', () => {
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
    expect(compiled.querySelector('section[aria-label="Accepted friends"]')?.textContent).toContain(
      'You have not added any friends yet.'
    );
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
});
