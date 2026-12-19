import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { UserProfile } from '../../core/models/auth.models';
import { CommentResponse, PostResponse } from '../../core/models/post.models';
import { AuthService } from '../../core/services/auth.service';
import { PostService } from '../../core/services/post.service';
import { FeedComponent } from './feed.component';

describe('FeedComponent', () => {
  const currentUser: UserProfile = {
    id: 'user-1',
    username: 'alice',
    email: 'alice@example.com',
    displayName: 'Alice Johnson',
    avatarUrl: null,
    coverUrl: null,
    bio: null,
    createdAtUtc: '2026-01-01T00:00:00Z',
    updatedAtUtc: '2026-01-01T00:00:00Z'
  };

  const samplePost: PostResponse = {
    id: 'post-1',
    authorId: 'user-1',
    authorUsername: 'alice',
    authorDisplayName: 'Alice Johnson',
    content: 'Hello refreshed feed!',
    createdAtUtc: '2026-01-02T10:00:00Z',
    updatedAtUtc: '2026-01-02T10:00:00Z',
    isEdited: false,
    commentCount: 1,
    likeCount: 2,
    isLikedByCurrentUser: false,
    audience: 'Friends'
  };

  const sampleComment: CommentResponse = {
    id: 'comment-1',
    postId: 'post-1',
    authorId: 'user-2',
    authorUsername: 'bob',
    authorDisplayName: 'Bob Smith',
    content: 'Looking great!',
    createdAtUtc: '2026-01-02T10:05:00Z'
  };

  function setup(options: { authenticated?: boolean; posts?: PostResponse[]; hasMore?: boolean; failLoad?: boolean } = {}) {
    const authenticated = options.authenticated ?? true;
    const posts = options.posts ?? [samplePost];
    const hasMore = options.hasMore ?? false;

    const authStub = {
      isAuthenticated: signal(authenticated),
      currentUser: signal<UserProfile | null>(authenticated ? currentUser : null)
    };

    const postServiceSpy = {
      getFeed: vi.fn(() =>
        options.failLoad
          ? throwError(() => ({ error: { message: 'Feed unavailable' } }))
          : of({
              posts,
              totalCount: posts.length,
              hasMore,
              nextCursor: hasMore ? 'cursor-2' : null
            })
      ),
      createPost: vi.fn((payload: { content: string; audience?: PostResponse['audience'] }) =>
        of({
          ...samplePost,
          id: 'post-new',
          content: payload.content,
          audience: payload.audience ?? 'Public',
          likeCount: 0,
          commentCount: 0
        })
      ),
      updatePost: vi.fn((id: string, payload: { content: string; audience?: PostResponse['audience'] }) =>
        of({
          ...samplePost,
          id,
          content: payload.content,
          audience: payload.audience ?? 'Public',
          isEdited: true
        })
      ),
      deletePost: vi.fn(() => of(void 0)),
      likePost: vi.fn((postId: string) =>
        of({ postId, likeCount: 3, isLikedByCurrentUser: true })
      ),
      unlikePost: vi.fn((postId: string) =>
        of({ postId, likeCount: 1, isLikedByCurrentUser: false })
      ),
      getComments: vi.fn(() => of({ comments: [sampleComment], totalCount: 1 })),
      createComment: vi.fn((postId: string, payload: { content: string }) =>
        of({
          id: 'comment-2',
          postId,
          authorId: currentUser.id,
          authorUsername: currentUser.username,
          authorDisplayName: currentUser.displayName,
          content: payload.content,
          createdAtUtc: '2026-01-02T10:10:00Z'
        })
      )
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authStub },
        { provide: PostService, useValue: postServiceSpy }
      ]
    });

    const fixture: ComponentFixture<FeedComponent> = TestBed.createComponent(FeedComponent);
    fixture.detectChanges();
    return { fixture, postServiceSpy };
  }

  it('renders composer, post cards, audience badges, and engagement counts for signed-in users', () => {
    const { fixture } = setup({ authenticated: true });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('form.composer-card')).not.toBeNull();
    expect(compiled.textContent).toContain('Alice Johnson');
    expect(compiled.textContent).toContain('Hello refreshed feed!');
    expect(compiled.querySelector('.audience-badge')?.textContent?.trim()).toBe('Friends');
    expect(compiled.textContent).toContain('2 likes');
    expect(compiled.textContent).toContain('1 comment');
  });

  it('shows guest sign-in banner when unauthenticated and disables like button', () => {
    const { fixture } = setup({ authenticated: false });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('form.composer-card')).toBeNull();
    expect(compiled.textContent).toContain('Sign in');
    const likeBtn = compiled.querySelector('.btn-like') as HTMLButtonElement;
    expect(likeBtn.disabled).toBe(true);
  });

  it('publishes a new post from the composer and prepends it to the feed', () => {
    const { fixture, postServiceSpy } = setup({ authenticated: true });
    const component = fixture.componentInstance;

    component.newContent = 'Fresh update';
    component.newAudience = 'OnlyMe';
    component.createPost();
    fixture.detectChanges();

    expect(postServiceSpy.createPost).toHaveBeenCalledWith({
      content: 'Fresh update',
      audience: 'OnlyMe'
    });
    expect(component.posts()[0].content).toBe('Fresh update');
    expect(component.newContent).toBe('');
  });

  it('toggles like state, expands comments, and submits a comment', () => {
    const { fixture, postServiceSpy } = setup({ authenticated: true });
    const compiled = fixture.nativeElement as HTMLElement;

    const likeBtn = compiled.querySelector('.btn-like') as HTMLButtonElement;
    likeBtn.click();
    fixture.detectChanges();

    expect(postServiceSpy.likePost).toHaveBeenCalledWith('post-1');
    expect(likeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(compiled.textContent).toContain('3 likes');

    const commentToggle = compiled.querySelector('.btn-comment') as HTMLButtonElement;
    commentToggle.click();
    fixture.detectChanges();

    expect(postServiceSpy.getComments).toHaveBeenCalledWith('post-1');
    expect(compiled.textContent).toContain('Looking great!');

    fixture.componentInstance.updateCommentDraft('post-1', 'Thanks Bob!');
    fixture.componentInstance.submitComment('post-1');
    fixture.detectChanges();

    expect(postServiceSpy.createComment).toHaveBeenCalledWith('post-1', { content: 'Thanks Bob!' });
    expect(compiled.textContent).toContain('Thanks Bob!');
    expect(compiled.textContent).toContain('2 comments');
  });

  it('supports owner edit and delete interactions', () => {
    const { fixture, postServiceSpy } = setup({ authenticated: true });
    const component = fixture.componentInstance;

    component.startEdit(samplePost);
    component.editContent = 'Updated post text';
    component.editAudience = 'Public';
    component.saveEdit('post-1');
    fixture.detectChanges();

    expect(postServiceSpy.updatePost).toHaveBeenCalledWith('post-1', {
      content: 'Updated post text',
      audience: 'Public'
    });
    expect(component.posts()[0].isEdited).toBe(true);

    component.deletePost('post-1');
    fixture.detectChanges();

    expect(postServiceSpy.deletePost).toHaveBeenCalledWith('post-1');
    expect(component.posts().length).toBe(0);
  });

  it('renders empty state, error banner, and load more pagination control', () => {
    const emptySetup = setup({ posts: [] });
    expect((emptySetup.fixture.nativeElement as HTMLElement).textContent).toContain('No posts yet');

    const errorSetup = setup({ failLoad: true });
    expect((errorSetup.fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain(
      'Feed unavailable'
    );

    const pagedSetup = setup({ hasMore: true });
    const loadMoreBtn = Array.from(
      (pagedSetup.fixture.nativeElement as HTMLElement).querySelectorAll('button')
    ).find((b) => b.textContent?.includes('Load more posts'));
    expect(loadMoreBtn).toBeTruthy();
    loadMoreBtn!.click();
    expect(pagedSetup.postServiceSpy.getFeed).toHaveBeenCalledWith(10, 0, undefined, 'cursor-2');
  });
});
