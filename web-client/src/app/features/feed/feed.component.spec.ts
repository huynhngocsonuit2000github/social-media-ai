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

  it('expands composer rows and counter on focus or content, and collapses after submit', async () => {
    const { fixture } = setup({ authenticated: true });
    await fixture.whenStable();
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const compiled = fixture.nativeElement as HTMLElement;
    const textarea = compiled.querySelector('form.composer-card textarea') as HTMLTextAreaElement;

    expect(textarea.getAttribute('rows')).toBe('2');
    expect(compiled.textContent).not.toContain('/ 2000');

    textarea.dispatchEvent(new Event('focus'));
    fixture.detectChanges();

    expect(component.composerExpanded()).toBe(true);
    expect(textarea.getAttribute('rows')).toBe('4');
    expect(compiled.textContent).toContain('0 / 2000');

    component.newContent = 'Expanded update';
    component.createPost();
    fixture.detectChanges();

    expect(component.composerExpanded()).toBe(false);
    expect(textarea.getAttribute('rows')).toBe('2');
    expect(compiled.textContent).not.toContain('/ 2000');

    textarea.value = 'Draft without focus';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    expect(component.newContent).toBe('Draft without focus');
    expect(textarea.getAttribute('rows')).toBe('4');
    expect(compiled.textContent).toContain('19 / 2000');
  });

  it('toggles owner options menu aria-expanded and reveals edit and delete actions', () => {
    const { fixture } = setup({ authenticated: true });
    const compiled = fixture.nativeElement as HTMLElement;
    const optionsBtn = compiled.querySelector('button[aria-label="Post options"]') as HTMLButtonElement;

    expect(optionsBtn).not.toBeNull();
    expect(optionsBtn.getAttribute('aria-expanded')).toBe('false');
    expect(optionsBtn.getAttribute('aria-controls')).toBeNull();
    expect(compiled.querySelector('.owner-menu')).toBeNull();

    optionsBtn.click();
    fixture.detectChanges();

    expect(optionsBtn.getAttribute('aria-expanded')).toBe('true');
    expect(optionsBtn.getAttribute('aria-controls')).toBe('owner-menu-post-1');
    const ownerMenu = compiled.querySelector('#owner-menu-post-1');
    expect(ownerMenu).not.toBeNull();
    expect(ownerMenu?.textContent).toContain('Edit');
    expect(ownerMenu?.textContent).toContain('Delete');

    optionsBtn.click();
    fixture.detectChanges();

    expect(optionsBtn.getAttribute('aria-expanded')).toBe('false');
    expect(optionsBtn.getAttribute('aria-controls')).toBeNull();
    expect(compiled.querySelector('.owner-menu')).toBeNull();
  });

  it('renders non-owner action as a profile link and hides decorative engagement glyphs', () => {
    const otherPost: PostResponse = {
      ...samplePost,
      id: 'post-2',
      authorId: 'user-2',
      authorUsername: 'bob',
      authorDisplayName: 'Bob Smith'
    };
    const { fixture } = setup({ authenticated: true, posts: [otherPost] });
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('button[aria-label="Post options"]')).toBeNull();
    const profileLink = compiled.querySelector('a.icon-btn[aria-label="View author profile"]') as HTMLAnchorElement | null;
    expect(profileLink).not.toBeNull();
    expect(profileLink?.getAttribute('href')).toBe('/users/user-2');
    expect(profileLink?.querySelector('span[aria-hidden="true"]')?.textContent?.trim()).toBe('···');

    expect(compiled.querySelector('.stats span[aria-hidden="true"]')?.textContent).toContain('♡');
    expect(compiled.querySelector('.btn-like span[aria-hidden="true"]')?.textContent?.trim()).toBe('♡');
    expect(compiled.querySelector('.btn-comment span[aria-hidden="true"]')?.textContent?.trim()).toBe('▤');
  });

  it('toggles comment button aria-expanded and aria-controls', () => {
    const { fixture } = setup({ authenticated: true });
    const compiled = fixture.nativeElement as HTMLElement;
    const commentToggle = compiled.querySelector('.btn-comment') as HTMLButtonElement;

    expect(commentToggle.getAttribute('aria-expanded')).toBe('false');
    expect(commentToggle.getAttribute('aria-controls')).toBeNull();
    expect(compiled.querySelector('#comments-post-1')).toBeNull();

    commentToggle.click();
    fixture.detectChanges();

    expect(commentToggle.getAttribute('aria-expanded')).toBe('true');
    expect(commentToggle.getAttribute('aria-controls')).toBe('comments-post-1');
    expect(compiled.querySelector('#comments-post-1')).not.toBeNull();

    commentToggle.click();
    fixture.detectChanges();

    expect(commentToggle.getAttribute('aria-expanded')).toBe('false');
    expect(commentToggle.getAttribute('aria-controls')).toBeNull();
    expect(compiled.querySelector('#comments-post-1')).toBeNull();
  });

  it('deduplicates posts on initial load and cursor pagination', () => {
    const duplicatePost: PostResponse = { ...samplePost };
    const { fixture, postServiceSpy } = setup({ posts: [samplePost, duplicatePost], hasMore: true });
    const component = fixture.componentInstance;

    expect(component.posts().map((p) => p.id)).toEqual(['post-1']);

    const secondPagePost: PostResponse = {
      ...samplePost,
      id: 'post-2',
      content: 'Second page post'
    };
    postServiceSpy.getFeed.mockReturnValueOnce(
      of({
        posts: [duplicatePost, secondPagePost],
        totalCount: 2,
        hasMore: false,
        nextCursor: null
      })
    );

    component.loadMore();
    fixture.detectChanges();

    expect(postServiceSpy.getFeed).toHaveBeenCalledWith(10, 0, undefined, 'cursor-2');
    expect(component.posts().map((p) => p.id)).toEqual(['post-1', 'post-2']);
    expect(component.hasMore()).toBe(false);
  });

  it('renders non-owner options as a profile link and marks engagement icons aria-hidden', () => {
    const nonOwnerPost: PostResponse = {
      ...samplePost,
      id: 'post-other',
      authorId: 'user-2',
      authorUsername: 'bob',
      authorDisplayName: 'Bob Smith'
    };
    const { fixture } = setup({ authenticated: true, posts: [nonOwnerPost] });
    const compiled = fixture.nativeElement as HTMLElement;

    const profileLink = compiled.querySelector('a.icon-btn[aria-label="View author profile"]');
    expect(profileLink).not.toBeNull();
    expect(compiled.querySelector('button.icon-btn[aria-label="Post options"]')).toBeNull();

    const likeIcon = compiled.querySelector('.btn-like span[aria-hidden="true"]');
    const commentIcon = compiled.querySelector('.btn-comment span[aria-hidden="true"]');
    expect(likeIcon).not.toBeNull();
    expect(commentIcon).not.toBeNull();
  });
});
