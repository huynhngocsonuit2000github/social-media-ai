import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SearchService } from './search.service';

describe('SearchService', () => {
  let service: SearchService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(SearchService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('requests paginated user search from Identity Service via gateway', () => {
    service.searchUsers('alice', 2, 10).subscribe((res) => {
      expect(res.query).toBe('alice');
      expect(res.totalCount).toBe(12);
      expect(res.users.length).toBe(1);
      expect(res.hasMore).toBe(false);
    });

    const req = httpMock.expectOne(
      (r) =>
        r.url.endsWith('/users/search') &&
        r.params.get('q') === 'alice' &&
        r.params.get('page') === '2' &&
        r.params.get('pageSize') === '10'
    );
    expect(req.request.method).toBe('GET');
    req.flush({
      query: 'alice',
      users: [
        {
          id: 'u1',
          username: 'alice',
          displayName: 'Alice',
          avatarUrl: null,
          bio: 'Engineer',
          createdAtUtc: '2026-01-01T00:00:00Z'
        }
      ],
      totalCount: 12,
      page: 2,
      pageSize: 10,
      hasMore: false
    });
  });

  it('requests paginated post search from Social Service via gateway', () => {
    service.searchPosts('milestone', 1, 10).subscribe((res) => {
      expect(res.query).toBe('milestone');
      expect(res.totalCount).toBe(1);
      expect(res.posts.length).toBe(1);
      expect(res.posts[0].audience).toBe('Public');
    });

    const req = httpMock.expectOne(
      (r) =>
        r.url.endsWith('/posts/search') &&
        r.params.get('q') === 'milestone' &&
        r.params.get('page') === '1' &&
        r.params.get('pageSize') === '10'
    );
    expect(req.request.method).toBe('GET');
    req.flush({
      query: 'milestone',
      posts: [
        {
          id: 'p1',
          authorId: 'u1',
          authorUsername: 'alice',
          authorDisplayName: 'Alice',
          content: 'Reached milestone today',
          createdAtUtc: '2026-01-02T00:00:00Z',
          updatedAtUtc: '2026-01-02T00:00:00Z',
          isEdited: false,
          commentCount: 2,
          likeCount: 5,
          isLikedByCurrentUser: false,
          audience: 'Public'
        }
      ],
      totalCount: 1,
      page: 1,
      pageSize: 10,
      hasMore: false
    });
  });
});
