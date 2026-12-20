import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { NotificationListResponse, NotificationResponse } from '../../core/models/post.models';
import { NotificationService } from '../../core/services/notification.service';
import { NotificationsComponent } from './notifications.component';

describe('NotificationsComponent', () => {
  const unreadItem: NotificationResponse = {
    id: 'notif-1',
    recipientUserId: 'user-1',
    actorUserId: 'user-2',
    actorUsername: 'bob',
    actorDisplayName: 'Bob Smith',
    postId: 'post-1',
    commentId: 'comment-1',
    type: 'CommentCreated',
    message: 'Bob Smith commented on your post.',
    isRead: false,
    createdAtUtc: '2026-01-03T12:00:00Z'
  };

  function setup(options: { items?: NotificationResponse[]; failLoad?: boolean } = {}) {
    const items = options.items ?? [unreadItem];

    const notificationServiceSpy = {
      getNotifications: vi.fn(() =>
        options.failLoad
          ? throwError(() => ({ error: { message: 'Notifications service down' } }))
          : of({
              notifications: items,
              totalCount: items.length,
              unreadCount: items.filter((n) => !n.isRead).length
            })
      ),
      markAsRead: vi.fn((id: string) =>
        of({
          ...unreadItem,
          id,
          isRead: true
        })
      )
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [NotificationsComponent],
      providers: [
        provideRouter([]),
        { provide: NotificationService, useValue: notificationServiceSpy }
      ]
    });

    const fixture: ComponentFixture<NotificationsComponent> = TestBed.createComponent(NotificationsComponent);
    fixture.detectChanges();
    return { fixture, notificationServiceSpy };
  }

  it('renders unread notification with avatar and updates state when marked as read', () => {
    const { fixture, notificationServiceSpy } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('1 unread notification');
    expect(compiled.textContent).toContain('Bob Smith');
    expect(compiled.querySelector('.notification-card.unread')).not.toBeNull();
    expect(compiled.querySelector('app-avatar')).not.toBeNull();

    const markBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mark as read')
    ) as HTMLButtonElement;
    markBtn.click();
    fixture.detectChanges();

    expect(notificationServiceSpy.markAsRead).toHaveBeenCalledWith('notif-1');
    expect(compiled.textContent).toContain('All caught up');
    expect(compiled.querySelector('.notification-card.unread')).toBeNull();
    expect(compiled.textContent).toContain('Read');
  });

  it('renders empty state when there are no notifications and alert banner on error', () => {
    const emptySetup = setup({ items: [] });
    expect((emptySetup.fixture.nativeElement as HTMLElement).textContent).toContain('No notifications yet');

    const errorSetup = setup({ failLoad: true });
    expect((errorSetup.fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain(
      'Notifications service down'
    );
  });

  it('renders backend notification message copy for friend notifications instead of hardcoded comment text', () => {
    const friendRequestNotification: NotificationResponse = {
      id: 'notif-2',
      recipientUserId: 'user-1',
      actorUserId: 'user-3',
      actorUsername: 'jane',
      actorDisplayName: 'Jane Doe',
      postId: '',
      commentId: '',
      type: 'friend_request',
      message: 'Jane Doe sent you a friend request.',
      isRead: false,
      createdAtUtc: '2026-01-04T12:00:00Z'
    };

    const friendAcceptedNotification: NotificationResponse = {
      id: 'notif-3',
      recipientUserId: 'user-1',
      actorUserId: 'user-4',
      actorUsername: 'alex',
      actorDisplayName: 'Alex Lee',
      postId: '',
      commentId: '',
      type: 'friend_accepted',
      message: 'Alex Lee accepted your friend request.',
      isRead: true,
      createdAtUtc: '2026-01-05T12:00:00Z'
    };

    const { fixture } = setup({ items: [friendRequestNotification, friendAcceptedNotification] });
    const compiled = fixture.nativeElement as HTMLElement;
    const messages = Array.from(compiled.querySelectorAll('.notification-message')).map((el) =>
      el.textContent?.trim()
    );

    expect(messages[0]).toContain('Jane Doe');
    expect(messages[0]).toContain('@jane');
    expect(messages[0]).toContain('sent you a friend request.');
    expect(messages[0]).not.toContain('commented on your post.');

    expect(messages[1]).toContain('Alex Lee');
    expect(messages[1]).toContain('@alex');
    expect(messages[1]).toContain('accepted your friend request.');
    expect(messages[1]).not.toContain('commented on your post.');
  });

  it('shows loading status without fabricating notifications while loading', () => {
    const pending$ = new Subject<NotificationListResponse>();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [NotificationsComponent],
      providers: [
        provideRouter([]),
        {
          provide: NotificationService,
          useValue: {
            getNotifications: vi.fn(() => pending$.asObservable()),
            markAsRead: vi.fn()
          }
        }
      ]
    });

    const fixture = TestBed.createComponent(NotificationsComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('[role="status"]')?.textContent).toContain('Loading notifications');
    expect(compiled.querySelector('app-skeleton')).not.toBeNull();
    expect(compiled.querySelector('.notification-card')).toBeNull();
  });

  it('shows up-to-date banner when all notifications are read and keeps consistent avatar sizes', () => {
    const readItem: NotificationResponse = { ...unreadItem, id: 'notif-read', isRead: true };
    const { fixture } = setup({ items: [unreadItem, readItem] });
    const compiled = fixture.nativeElement as HTMLElement;

    const avatars = Array.from(compiled.querySelectorAll('.notification-card app-avatar .avatar-root'));
    expect(avatars.length).toBe(2);
    expect(avatars[0].classList.contains('avatar-md')).toBe(true);
    expect(avatars[1].classList.contains('avatar-md')).toBe(true);

    const pill = compiled.querySelector('.notifications-head .pill');
    expect(pill?.textContent).toContain('1 unread notification');

    const markAllBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mark all as read')
    ) as HTMLButtonElement;
    markAllBtn.click();
    fixture.detectChanges();

    expect(compiled.querySelector('.all-read-banner')?.textContent).toContain("You're up to date");
    expect(compiled.querySelectorAll('.notification-card').length).toBe(2);
    expect(compiled.querySelector('.notification-card.unread')).toBeNull();
  });

  it('handles partial failures honestly during mark all as read', () => {
    const secondUnread: NotificationResponse = { ...unreadItem, id: 'notif-2', message: 'Bob Smith liked your post.' };
    const { fixture, notificationServiceSpy } = setup({ items: [unreadItem, secondUnread] });
    notificationServiceSpy.markAsRead.mockImplementation((id: string) =>
      id === 'notif-2'
        ? throwError(() => ({ error: { message: 'Temporary failure' } }))
        : of({ ...unreadItem, id, isRead: true })
    );

    const compiled = fixture.nativeElement as HTMLElement;
    const markAllBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mark all as read')
    ) as HTMLButtonElement;
    markAllBtn.click();
    fixture.detectChanges();

    expect(compiled.querySelectorAll('.notification-card.unread').length).toBe(1);
    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('1 notification could not be marked as read');
  });

  it('clears stale notifications when reload fails and recovers on retry', () => {
    const { fixture, notificationServiceSpy } = setup({ items: [unreadItem] });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelectorAll('.notification-card').length).toBe(1);

    notificationServiceSpy.getNotifications.mockReturnValueOnce(
      throwError(() => ({ error: { message: 'Gateway timeout' } }))
    );
    fixture.componentInstance.loadNotifications();
    fixture.detectChanges();

    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('Gateway timeout');
    expect(compiled.querySelector('.notification-card')).toBeNull();

    const retryBtn = Array.from(compiled.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retry')
    ) as HTMLButtonElement;
    retryBtn.click();
    fixture.detectChanges();

    expect(compiled.querySelector('[role="alert"]')).toBeNull();
    expect(compiled.querySelectorAll('.notification-card').length).toBe(1);
  });

  it('deduplicates username prefix when displayName is blank and links actor name once for keyboard nav', () => {
    const noDisplayNameItem: NotificationResponse = {
      ...unreadItem,
      id: 'notif-no-name',
      actorUsername: 'charlie',
      actorDisplayName: '',
      message: 'charlie commented on your post.'
    };
    const { fixture } = setup({ items: [noDisplayNameItem] });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(fixture.componentInstance.notificationText(noDisplayNameItem)).toBe('commented on your post.');
    expect(compiled.querySelector('.notif-text')?.textContent?.trim()).toBe('charlie commented on your post.');

    const actorLink = compiled.querySelector('.actor-link') as HTMLAnchorElement | null;
    expect(actorLink).not.toBeNull();
    expect(actorLink?.textContent?.trim()).toBe('charlie');
    expect(actorLink?.getAttribute('href')).toBe(`/users/${noDisplayNameItem.actorUserId}`);

    const avatarLink = compiled.querySelector('.notif-avatar-link');
    expect(avatarLink?.getAttribute('tabindex')).toBe('-1');
    expect(avatarLink?.getAttribute('aria-hidden')).toBe('true');

    const markBtn = compiled.querySelector('.mark-read-btn') as HTMLButtonElement | null;
    expect(markBtn?.hasAttribute('aria-label')).toBe(false);
    expect(markBtn?.textContent?.trim()).toBe('Mark as read');
  });

  it('keeps notification unread when markAsRead fails and blocks concurrent markAllAsRead', () => {
    const secondUnread: NotificationResponse = { ...unreadItem, id: 'notif-2' };
    const { fixture, notificationServiceSpy } = setup({ items: [unreadItem, secondUnread] });
    const compiled = fixture.nativeElement as HTMLElement;

    notificationServiceSpy.markAsRead.mockReturnValueOnce(
      throwError(() => ({ error: { message: 'Persist failed' } }))
    );

    const markBtn = compiled.querySelector('.mark-read-btn') as HTMLButtonElement;
    markBtn.click();
    fixture.detectChanges();

    expect(compiled.querySelectorAll('.notification-card.unread').length).toBe(2);
    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('Persist failed');

    notificationServiceSpy.markAsRead.mockClear();
    fixture.componentInstance.markingId.set('notif-1');
    fixture.componentInstance.markAllAsRead();
    expect(notificationServiceSpy.markAsRead).not.toHaveBeenCalled();
  });
});
