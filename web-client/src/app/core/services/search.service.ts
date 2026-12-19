import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PostSearchResponse, UserSearchResponse } from '../models/search.models';

@Injectable({ providedIn: 'root' })
export class SearchService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = environment.apiBaseUrl.replace(/\/+$/, '');

  searchUsers(query: string, page = 1, pageSize = 10): Observable<UserSearchResponse> {
    const params = new HttpParams()
      .set('q', query)
      .set('page', page)
      .set('pageSize', pageSize);

    return this.http.get<UserSearchResponse>(`${this.apiBaseUrl}/users/search`, { params });
  }

  searchPosts(query: string, page = 1, pageSize = 10): Observable<PostSearchResponse> {
    const params = new HttpParams()
      .set('q', query)
      .set('page', page)
      .set('pageSize', pageSize);

    return this.http.get<PostSearchResponse>(`${this.apiBaseUrl}/posts/search`, { params });
  }
}
