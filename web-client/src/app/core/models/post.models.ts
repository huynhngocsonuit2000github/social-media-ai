export type PostAudience = 'Public' | 'Friends' | 'OnlyMe';

export interface PostResponse {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  content: string;
  createdAtUtc: string;
  updatedAtUtc: string;
  isEdited: boolean;
  commentCount: number;
  likeCount: number;
  isLikedByCurrentUser: boolean;
  audience: PostAudience;
}

export interface PostLikeResponse {
  postId: string;
  likeCount: number;
  isLikedByCurrentUser: boolean;
}

export interface FeedResponse {
  posts: PostResponse[];
  totalCount: number;
  nextCursor?: string | null;
  hasMore?: boolean;
}

export interface CreatePostRequest {
  content: string;
  audience?: PostAudience;
}

export interface UpdatePostRequest {
  content: string;
  audience?: PostAudience;
}

export interface CommentResponse {
  id: string;
  postId: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  content: string;
  createdAtUtc: string;
}

export interface CommentListResponse {
  comments: CommentResponse[];
  totalCount: number;
}

export interface CreateCommentRequest {
  content: string;
}

export interface NotificationResponse {
  id: string;
  recipientUserId: string;
  actorUserId: string;
  actorUsername: string;
  actorDisplayName: string;
  postId: string;
  commentId: string;
  type: string;
  message: string;
  isRead: boolean;
  createdAtUtc: string;
}

export interface NotificationListResponse {
  notifications: NotificationResponse[];
  totalCount: number;
  unreadCount: number;
}
