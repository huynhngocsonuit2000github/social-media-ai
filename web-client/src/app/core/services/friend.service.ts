import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  FriendListResponse,
  FriendshipStatusResponse,
  PendingFriendRequestsResponse
} from '../models/friend.models';

@Injectable({ providedIn: 'root' })
export class FriendService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = environment.apiBaseUrl;

  getFriends(): Observable<FriendListResponse> {
    return this.http.get<FriendListResponse>(`${this.apiBaseUrl}/friends`);
  }

  getPendingRequests(): Observable<PendingFriendRequestsResponse> {
    return this.http.get<PendingFriendRequestsResponse>(`${this.apiBaseUrl}/friends/requests`);
  }

  getStatus(targetUserId: string): Observable<FriendshipStatusResponse> {
    return this.http.get<FriendshipStatusResponse>(`${this.apiBaseUrl}/friends/status/${targetUserId}`);
  }

  sendRequest(targetUserId: string): Observable<FriendshipStatusResponse> {
    return this.http.post<FriendshipStatusResponse>(`${this.apiBaseUrl}/friends/requests/${targetUserId}`, {});
  }

  acceptRequest(targetUserId: string): Observable<FriendshipStatusResponse> {
    return this.http.post<FriendshipStatusResponse>(`${this.apiBaseUrl}/friends/requests/${targetUserId}/accept`, {});
  }

  rejectRequest(targetUserId: string): Observable<FriendshipStatusResponse> {
    return this.http.post<FriendshipStatusResponse>(`${this.apiBaseUrl}/friends/requests/${targetUserId}/reject`, {});
  }

  cancelRequest(targetUserId: string): Observable<FriendshipStatusResponse> {
    return this.http.post<FriendshipStatusResponse>(`${this.apiBaseUrl}/friends/requests/${targetUserId}/cancel`, {});
  }

  unfriend(targetUserId: string): Observable<FriendshipStatusResponse> {
    return this.http.delete<FriendshipStatusResponse>(`${this.apiBaseUrl}/friends/${targetUserId}`);
  }
}
