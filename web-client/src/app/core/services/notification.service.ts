import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { NotificationListResponse, NotificationResponse } from '../models/post.models';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = environment.apiBaseUrl;

  getNotifications(): Observable<NotificationListResponse> {
    return this.http.get<NotificationListResponse>(`${this.apiBaseUrl}/notifications`);
  }

  markAsRead(id: string): Observable<NotificationResponse> {
    return this.http.post<NotificationResponse>(`${this.apiBaseUrl}/notifications/${id}/read`, {});
  }
}
