export type FriendshipStatus =
  | 'None'
  | 'PendingOutgoing'
  | 'PendingIncoming'
  | 'Accepted';

export interface FriendUserResponse {
  friendshipId: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  status: FriendshipStatus;
  createdAtUtc: string;
  acceptedAtUtc?: string | null;
}

export interface FriendshipStatusResponse {
  targetUserId: string;
  status: FriendshipStatus;
  friendshipId?: string | null;
  createdAtUtc?: string | null;
  acceptedAtUtc?: string | null;
}

export interface FriendListResponse {
  friends: FriendUserResponse[];
  totalCount: number;
}

export interface PendingFriendRequestsResponse {
  incoming: FriendUserResponse[];
  outgoing: FriendUserResponse[];
  incomingCount: number;
  outgoingCount: number;
}
