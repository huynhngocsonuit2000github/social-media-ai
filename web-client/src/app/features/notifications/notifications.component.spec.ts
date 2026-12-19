import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { NotificationResponse } from '../../core/models/post.models';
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
});
