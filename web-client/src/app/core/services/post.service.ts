import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CommentListResponse,
  CommentResponse,
  CreateCommentRequest,
  CreatePostRequest,
  FeedResponse,
  PostLikeResponse,
  PostResponse,
  UpdatePostRequest
} from '../models/post.models';

@Injectable({ providedIn: 'root' })
export class PostService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = environment.apiBaseUrl;

  getFeed(limit = 50, offset = 0, authorId?: string, cursor?: string): Observable<FeedResponse> {
    let params = new HttpParams()
      .set('limit', limit)
      .set('offset', offset);

    if (authorId) {
      params = params.set('authorId', authorId);
    }

    if (cursor) {
      params = params.set('cursor', cursor);
    }

    return this.http.get<FeedResponse>(`${this.apiBaseUrl}/posts`, { params });
  }

  createPost(request: CreatePostRequest): Observable<PostResponse> {
    return this.http.post<PostResponse>(`${this.apiBaseUrl}/posts`, request);
  }

  updatePost(id: string, request: UpdatePostRequest): Observable<PostResponse> {
    return this.http.put<PostResponse>(`${this.apiBaseUrl}/posts/${id}`, request);
  }

  deletePost(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiBaseUrl}/posts/${id}`);
  }

  getComments(postId: string): Observable<CommentListResponse> {
    return this.http.get<CommentListResponse>(`${this.apiBaseUrl}/posts/${postId}/comments`);
  }

  createComment(postId: string, request: CreateCommentRequest): Observable<CommentResponse> {
    return this.http.post<CommentResponse>(`${this.apiBaseUrl}/posts/${postId}/comments`, request);
  }

  likePost(id: string): Observable<PostLikeResponse> {
    return this.http.post<PostLikeResponse>(`${this.apiBaseUrl}/posts/${id}/like`, {});
  }

  unlikePost(id: string): Observable<PostLikeResponse> {
    return this.http.delete<PostLikeResponse>(`${this.apiBaseUrl}/posts/${id}/like`);
  }
}
