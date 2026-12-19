import { PostResponse } from './post.models';

export type SearchTab = 'users' | 'posts';

export interface UserSearchItemResponse {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  createdAtUtc: string;
}

export interface UserSearchResponse {
  query: string;
  users: UserSearchItemResponse[];
  totalCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface PostSearchResponse {
  query: string;
  posts: PostResponse[];
  totalCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}
