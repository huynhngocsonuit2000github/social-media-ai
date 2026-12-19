import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PostService } from './post.service';

describe('PostService', () => {
  let service: PostService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(PostService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('requests latest-first feed with pagination params', () => {
    service.getFeed(25, 0).subscribe((res) => {
      expect(res.totalCount).toBe(1);
      expect(res.posts.length).toBe(1);
    });

    const req = httpMock.expectOne((r) => r.url.endsWith('/posts') && r.params.get('limit') === '25');
    expect(req.request.method).toBe('GET');
    req.flush({
      totalCount: 1,
      posts: [
        {
          id: 'p1',
          authorId: 'u1',
          authorUsername: 'alice',
          authorDisplayName: 'Alice',
          content: 'Hello world',
          createdAtUtc: '2026-01-01T00:00:00Z',
          updatedAtUtc: '2026-01-01T00:00:00Z',
          isEdited: false
        }
      ]
    });
  });

  it('creates, updates, and deletes a post', () => {
    service.createPost({ content: 'New post' }).subscribe((post) => {
      expect(post.id).toBe('p1');
    });
    const createReq = httpMock.expectOne((r) => r.url.endsWith('/posts') && r.method === 'POST');
    createReq.flush({
      id: 'p1',
      authorId: 'u1',
      authorUsername: 'alice',
      authorDisplayName: 'Alice',
      content: 'New post',
      createdAtUtc: '2026-01-01T00:00:00Z',
      updatedAtUtc: '2026-01-01T00:00:00Z',
      isEdited: false
    });

    service.updatePost('p1', { content: 'Edited' }).subscribe((post) => {
      expect(post.isEdited).toBe(true);
    });
    const updateReq = httpMock.expectOne((r) => r.url.endsWith('/posts/p1') && r.method === 'PUT');
    updateReq.flush({
      id: 'p1',
      authorId: 'u1',
      authorUsername: 'alice',
      authorDisplayName: 'Alice',
      content: 'Edited',
      createdAtUtc: '2026-01-01T00:00:00Z',
      updatedAtUtc: '2026-01-01T00:05:00Z',
      isEdited: true
    });

    service.deletePost('p1').subscribe();
    const deleteReq = httpMock.expectOne((r) => r.url.endsWith('/posts/p1') && r.method === 'DELETE');
    deleteReq.flush(null);
  });

  it('likes and unlikes a post', () => {
    service.likePost('p1').subscribe((res) => {
      expect(res.postId).toBe('p1');
      expect(res.likeCount).toBe(1);
      expect(res.isLikedByCurrentUser).toBe(true);
    });
    const likeReq = httpMock.expectOne((r) => r.url.endsWith('/posts/p1/like') && r.method === 'POST');
    likeReq.flush({ postId: 'p1', likeCount: 1, isLikedByCurrentUser: true });

    service.unlikePost('p1').subscribe((res) => {
      expect(res.postId).toBe('p1');
      expect(res.likeCount).toBe(0);
      expect(res.isLikedByCurrentUser).toBe(false);
    });
    const unlikeReq = httpMock.expectOne((r) => r.url.endsWith('/posts/p1/like') && r.method === 'DELETE');
    unlikeReq.flush({ postId: 'p1', likeCount: 0, isLikedByCurrentUser: false });
  });

  it('passes cursor query parameter when loading next feed page', () => {
    service.getFeed(10, 0, undefined, 'cursor-123').subscribe((res) => {
      expect(res.hasMore).toBe(false);
      expect(res.nextCursor).toBeNull();
    });

    const req = httpMock.expectOne(
      (r) =>
        r.url.endsWith('/posts') &&
        r.params.get('limit') === '10' &&
        r.params.get('cursor') === 'cursor-123'
    );
    expect(req.request.method).toBe('GET');
    req.flush({
      totalCount: 1,
      posts: [],
      nextCursor: null,
      hasMore: false
    });
  });
});
