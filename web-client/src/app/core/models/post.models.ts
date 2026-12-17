export interface PostResponse {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  content: string;
  createdAtUtc: string;
  updatedAtUtc: string;
  isEdited: boolean;
  likeCount: number;
  isLikedByCurrentUser: boolean;
}

export interface PostLikeResponse {
  postId: string;
  likeCount: number;
  isLikedByCurrentUser: boolean;
}

export interface FeedResponse {
  posts: PostResponse[];
  totalCount: number;
}

export interface CreatePostRequest {
  content: string;
}

export interface UpdatePostRequest {
  content: string;
}
