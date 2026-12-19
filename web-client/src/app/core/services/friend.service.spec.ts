import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { FriendService } from './friend.service';

describe('FriendService', () => {
  let service: FriendService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule]
    });
    service = TestBed.inject(FriendService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should send, accept, and unfriend requests against expected endpoints', () => {
    const targetId = '11111111-1111-1111-1111-111111111111';

    service.sendRequest(targetId).subscribe((res) => {
      expect(res.status).toBe('PendingOutgoing');
    });
    const sendReq = httpMock.expectOne(`${environment.apiBaseUrl}/friends/requests/${targetId}`);
    expect(sendReq.request.method).toBe('POST');
    sendReq.flush({ targetUserId: targetId, status: 'PendingOutgoing' });

    service.acceptRequest(targetId).subscribe((res) => {
      expect(res.status).toBe('Accepted');
    });
    const acceptReq = httpMock.expectOne(`${environment.apiBaseUrl}/friends/requests/${targetId}/accept`);
    expect(acceptReq.request.method).toBe('POST');
    acceptReq.flush({ targetUserId: targetId, status: 'Accepted' });

    service.unfriend(targetId).subscribe((res) => {
      expect(res.status).toBe('None');
    });
    const unfriendReq = httpMock.expectOne(`${environment.apiBaseUrl}/friends/${targetId}`);
    expect(unfriendReq.request.method).toBe('DELETE');
    unfriendReq.flush({ targetUserId: targetId, status: 'None' });
  });
});
