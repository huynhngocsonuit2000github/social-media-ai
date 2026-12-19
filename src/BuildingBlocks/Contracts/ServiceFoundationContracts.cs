using System.Text.Json.Serialization;

namespace SocialMedia.Contracts;

/// <summary>
/// Standardized health payload returned by gateway and domain microservices.
/// </summary>
public sealed record ServiceHealthResponse(
    string Service,
    string Status,
    DateTimeOffset TimestampUtc,
    DatabaseHealthInfo? Database = null);

/// <summary>
/// Database connectivity summary included in service health and status responses.
/// </summary>
public sealed record DatabaseHealthInfo(
    bool Connected,
    string Provider,
    string? DatabaseName = null,
    string? Message = null);

/// <summary>
/// Service metadata and operational readiness summary for foundation verification.
/// </summary>
public sealed record ServiceStatusResponse(
    string Service,
    string Version,
    string Environment,
    string Status,
    DateTimeOffset TimestampUtc,
    DatabaseHealthInfo Database,
    long FoundationRecordCount,
    bool AuthConfigurationReady);

/// <summary>
/// Gateway status response aggregating YARP cluster health across downstream services.
/// </summary>
public sealed record GatewayStatusResponse(
    string Service,
    string Version,
    string Environment,
    string Status,
    DateTimeOffset TimestampUtc,
    IReadOnlyList<DownstreamServiceHealth> DownstreamServices);

/// <summary>
/// Health summary for an upstream service reached through the API gateway.
/// </summary>
public sealed record DownstreamServiceHealth(
    string Name,
    string ClusterId,
    string RoutePrefix,
    string BaseAddress,
    string Status,
    bool Reachable,
    DatabaseHealthInfo? Database = null);

/// <summary>
/// Initial cross-service identity descriptor contract reserved for subsequent feature tasks.
/// </summary>
public sealed record UserIdentityDescriptor(
    Guid UserId,
    string Username,
    string DisplayName);

/// <summary>
/// Standardized problem payload for REST API error responses.
/// </summary>
public sealed record ApiErrorResponse(
    string Code,
    string Message,
    DateTimeOffset TimestampUtc);

/// <summary>
/// Request payload to register a new user account.
/// </summary>
public sealed record RegisterRequest(
    string Username,
    string Email,
    string Password,
    string? DisplayName = null,
    string? AvatarUrl = null);

/// <summary>
/// Request payload to authenticate an existing user by username or email.
/// </summary>
public sealed record LoginRequest(
    string Identifier,
    string Password);

/// <summary>
/// Authenticated user profile representation.
/// </summary>
public sealed record UserProfileResponse(
    Guid Id,
    string Username,
    string Email,
    string DisplayName,
    string? AvatarUrl,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset UpdatedAtUtc,
    string? CoverUrl = null,
    string? Bio = null);

/// <summary>
/// Response payload returned after successful registration or login.
/// </summary>
public sealed record AuthResponse(
    string AccessToken,
    DateTimeOffset ExpiresAtUtc,
    UserProfileResponse User);

/// <summary>
/// Request payload to update the authenticated user's profile.
/// </summary>
public sealed record UpdateProfileRequest(
    string DisplayName,
    string? AvatarUrl = null,
    string? CoverUrl = null,
    string? Bio = null);

/// <summary>
/// Visibility audience for a post.
/// </summary>
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum PostAudience
{
    Public = 0,
    Friends = 1,
    OnlyMe = 2
}

/// <summary>
/// Request payload to create a new text post.
/// </summary>
public sealed record CreatePostRequest(
    string Content,
    PostAudience Audience = PostAudience.Public);

/// <summary>
/// Request payload to update an existing text post.
/// </summary>
public sealed record UpdatePostRequest(
    string Content,
    PostAudience? Audience = null);

/// <summary>
/// Post representation returned by the Social Service API.
/// </summary>
public sealed record PostResponse(
    Guid Id,
    Guid AuthorId,
    string AuthorUsername,
    string AuthorDisplayName,
    string Content,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset UpdatedAtUtc,
    bool IsEdited,
    int CommentCount = 0,
    int LikeCount = 0,
    bool IsLikedByCurrentUser = false,
    PostAudience Audience = PostAudience.Public);

/// <summary>
/// Response payload returned after liking or unliking a post.
/// </summary>
public sealed record PostLikeResponse(
    Guid PostId,
    int LikeCount,
    bool IsLikedByCurrentUser);

/// <summary>
/// Latest-first news feed response payload.
/// </summary>
public sealed record FeedResponse(
    IReadOnlyList<PostResponse> Posts,
    int TotalCount,
    string? NextCursor = null,
    bool HasMore = false);

/// <summary>
/// Request payload to create a comment on a post.
/// </summary>
public sealed record CreateCommentRequest(
    string Content);

/// <summary>
/// Comment representation returned by the Social Service API.
/// </summary>
public sealed record CommentResponse(
    Guid Id,
    Guid PostId,
    Guid AuthorId,
    string AuthorUsername,
    string AuthorDisplayName,
    string Content,
    DateTimeOffset CreatedAtUtc);

/// <summary>
/// Ordered list of comments for a post.
/// </summary>
public sealed record CommentListResponse(
    IReadOnlyList<CommentResponse> Comments,
    int TotalCount);

/// <summary>
/// Persistent notification representation returned to the recipient user.
/// </summary>
public sealed record NotificationResponse(
    Guid Id,
    Guid RecipientUserId,
    Guid ActorUserId,
    string ActorUsername,
    string ActorDisplayName,
    Guid? PostId,
    Guid? CommentId,
    string Type,
    string Message,
    bool IsRead,
    DateTimeOffset CreatedAtUtc);

/// <summary>
/// Notification list response for the authenticated user.
/// </summary>
public sealed record NotificationListResponse(
    IReadOnlyList<NotificationResponse> Notifications,
    int TotalCount,
    int UnreadCount);

/// <summary>
/// Internal request payload for creating a persistent friend notification in SocialService.
/// </summary>
public sealed record CreateFriendNotificationRequest(
    Guid RecipientUserId,
    Guid ActorUserId,
    string ActorUsername,
    string ActorDisplayName,
    string Type,
    string Message);

/// <summary>
/// Friendship status values between two users.
/// </summary>
public static class FriendshipStatus
{
    public const string None = "None";
    public const string PendingOutgoing = "PendingOutgoing";
    public const string PendingIncoming = "PendingIncoming";
    public const string Accepted = "Accepted";
}

/// <summary>
/// Summary of a friend or pending friend request user.
/// </summary>
public sealed record FriendUserResponse(
    Guid FriendshipId,
    Guid UserId,
    string Username,
    string DisplayName,
    string? AvatarUrl,
    string Status,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset? AcceptedAtUtc = null);

/// <summary>
/// Response payload for a friendship state transition or status check.
/// </summary>
public sealed record FriendshipStatusResponse(
    Guid TargetUserId,
    string Status,
    Guid? FriendshipId = null,
    DateTimeOffset? CreatedAtUtc = null,
    DateTimeOffset? AcceptedAtUtc = null);

/// <summary>
/// List of accepted friends for the authenticated user.
/// </summary>
public sealed record FriendListResponse(
    IReadOnlyList<FriendUserResponse> Friends,
    int TotalCount);

/// <summary>
/// Incoming and outgoing pending friend requests for the authenticated user.
/// </summary>
public sealed record PendingFriendRequestsResponse(
    IReadOnlyList<FriendUserResponse> Incoming,
    IReadOnlyList<FriendUserResponse> Outgoing,
    int IncomingCount,
    int OutgoingCount);

/// <summary>
/// Public user summary returned in user search results (excludes private account fields such as email).
/// </summary>
public sealed record UserSearchItemResponse(
    Guid Id,
    string Username,
    string DisplayName,
    string? AvatarUrl,
    string? Bio,
    DateTimeOffset CreatedAtUtc);

/// <summary>
/// Paginated user search response returned by Identity Service.
/// </summary>
public sealed record UserSearchResponse(
    string Query,
    IReadOnlyList<UserSearchItemResponse> Users,
    int TotalCount,
    int Page,
    int PageSize,
    bool HasMore);

/// <summary>
/// Paginated visible post search response returned by Social Service.
/// </summary>
public sealed record PostSearchResponse(
    string Query,
    IReadOnlyList<PostResponse> Posts,
    int TotalCount,
    int Page,
    int PageSize,
    bool HasMore);
