using System.Collections.Concurrent;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.IdentityModel.Tokens;
using SocialMedia.Contracts;
using SocialService.Data;
using SocialService.Health;

var builder = WebApplication.CreateBuilder(args);

const string serviceName = "social-service";
const string serviceVersion = "1.0.0-foundation";

builder.Services.AddDbContext<SocialDbContext>((serviceProvider, options) =>
{
    var configuration = serviceProvider.GetRequiredService<IConfiguration>();
    var databaseProvider = configuration["Database:Provider"] ?? "PostgreSQL";
    if (string.Equals(databaseProvider, "InMemory", StringComparison.OrdinalIgnoreCase))
    {
        var inMemoryName = configuration["Database:InMemoryName"] ?? "social-foundation-db";
        options.UseInMemoryDatabase(inMemoryName);
        return;
    }

    var configuredConnection = configuration.GetConnectionString("DefaultConnection");
    var connectionString = string.IsNullOrWhiteSpace(configuredConnection)
        ? "Host=localhost;Port=5434;Database=social_db;Username=social_user"
        : configuredConnection;
    options.UseNpgsql(connectionString);
});

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        var jwtSection = builder.Configuration.GetSection("Jwt");
        var issuer = jwtSection["Issuer"];
        var audience = jwtSection["Audience"];
        var signingKey = jwtSection["SigningKey"];

        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = !string.IsNullOrWhiteSpace(issuer),
            ValidIssuer = issuer,
            ValidateAudience = !string.IsNullOrWhiteSpace(audience),
            ValidAudience = audience,
            ValidateIssuerSigningKey = !string.IsNullOrWhiteSpace(signingKey),
            IssuerSigningKey = !string.IsNullOrWhiteSpace(signingKey)
                ? new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey))
                : null,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(1),
            NameClaimType = JwtRegisteredClaimNames.UniqueName
        };
    });

builder.Services.AddAuthorization();

builder.Services.AddHttpClient("IdentityService", (serviceProvider, client) =>
{
    var configuration = serviceProvider.GetRequiredService<IConfiguration>();
    var baseUrl = configuration["IdentityService:BaseUrl"];
    if (!string.IsNullOrWhiteSpace(baseUrl) && Uri.TryCreate(baseUrl, UriKind.Absolute, out var uri))
    {
        client.BaseAddress = uri;
    }
    client.Timeout = TimeSpan.FromSeconds(5);
});

builder.Services
    .AddHealthChecks()
    .AddCheck("self", () => HealthCheckResult.Healthy(), tags: ["live"])
    .AddCheck<SocialDatabaseHealthCheck>("database", tags: ["ready"]);

builder.Services.AddOpenApi();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

await InitializeDatabaseSafelyAsync(app);

app.UseAuthentication();
app.UseAuthorization();

app.MapHealthChecks("/health");
app.MapHealthChecks("/health/live", new HealthCheckOptions
{
    Predicate = check => check.Tags.Contains("live")
});

app.MapGet("/api/health", BuildHealthResponseAsync);
app.MapGet("/api/social/health", BuildHealthResponseAsync);
app.MapGet("/api/social/status", BuildStatusResponseAsync);
app.MapGet("/api/social/me", (ClaimsPrincipal principal) =>
{
    var identity = ExtractUserIdentity(principal);
    return identity is null ? Results.Unauthorized() : Results.Ok(identity);
}).RequireAuthorization();

app.MapPost("/api/social/internal/notifications/friend", async (
    CreateFriendNotificationRequest request,
    SocialDbContext dbContext,
    CancellationToken ct) =>
{
    if (request.RecipientUserId == Guid.Empty || request.ActorUserId == Guid.Empty || string.IsNullOrWhiteSpace(request.Type))
    {
        return Results.BadRequest(new ApiErrorResponse(
            "invalid_notification",
            "RecipientUserId, ActorUserId, and Type are required.",
            DateTimeOffset.UtcNow));
    }

    var notification = new NotificationEntity
    {
        Id = Guid.NewGuid(),
        RecipientUserId = request.RecipientUserId,
        ActorUserId = request.ActorUserId,
        ActorUsername = request.ActorUsername,
        ActorDisplayName = request.ActorDisplayName,
        PostId = null,
        CommentId = null,
        Type = request.Type,
        Message = request.Message,
        IsRead = false,
        CreatedAtUtc = DateTimeOffset.UtcNow
    };

    dbContext.Notifications.Add(notification);
    await dbContext.SaveChangesAsync(ct);

    return Results.Created($"/api/notifications/{notification.Id}", ToNotificationResponse(notification));
});

app.MapGet("/api/posts", async (
    ClaimsPrincipal principal,
    HttpRequest httpRequest,
    IHttpClientFactory httpClientFactory,
    ILoggerFactory loggerFactory,
    SocialDbContext dbContext,
    int? limit,
    int? offset,
    string? cursor,
    Guid? authorId,
    CancellationToken ct) =>
{
    var normalizedLimit = Math.Clamp(limit ?? 50, 1, 100);
    var normalizedOffset = Math.Max(offset ?? 0, 0);
    var currentUserId = ExtractUserIdentity(principal)?.UserId;

    var query = dbContext.Posts.AsNoTracking();
    if (authorId.HasValue)
    {
        query = query.Where(p => p.AuthorId == authorId.Value);
    }

    if (currentUserId is null)
    {
        query = query.Where(p => p.Audience == PostAudience.Public);
    }
    else
    {
        var logger = loggerFactory.CreateLogger("PostAuthorization");
        var friendIds = await GetFriendIdsAsync(httpRequest, httpClientFactory, logger, ct);
        query = query.Where(p =>
            p.Audience == PostAudience.Public ||
            p.AuthorId == currentUserId.Value ||
            (p.Audience == PostAudience.Friends && friendIds.Contains(p.AuthorId)));
    }

    var totalCount = await query.CountAsync(ct);

    if (!string.IsNullOrWhiteSpace(cursor))
    {
        if (!TryDecodeFeedCursor(cursor, out var cursorCreatedAt, out var cursorId))
        {
            return Results.BadRequest(new ApiErrorResponse(
                "invalid_cursor",
                "The feed cursor is invalid.",
                DateTimeOffset.UtcNow));
        }

        query = query.Where(p =>
            p.CreatedAtUtc < cursorCreatedAt ||
            (p.CreatedAtUtc == cursorCreatedAt && p.Id.CompareTo(cursorId) < 0));
    }

    var orderedQuery = query
        .OrderByDescending(p => p.CreatedAtUtc)
        .ThenByDescending(p => p.Id);

    IQueryable<PostEntity> pagedQuery = string.IsNullOrWhiteSpace(cursor) && normalizedOffset > 0
        ? orderedQuery.Skip(normalizedOffset)
        : orderedQuery;

    var fetchedEntities = await pagedQuery
        .Take(normalizedLimit + 1)
        .ToListAsync(ct);

    var hasMore = fetchedEntities.Count > normalizedLimit;
    var postEntities = hasMore ? fetchedEntities.Take(normalizedLimit).ToList() : fetchedEntities;
    var nextCursor = hasMore && postEntities.Count > 0
        ? EncodeFeedCursor(postEntities[^1].CreatedAtUtc, postEntities[^1].Id)
        : null;

    var posts = await EnrichPostsAsync(postEntities, currentUserId, dbContext, ct);

    return Results.Ok(new FeedResponse(posts, totalCount, nextCursor, hasMore));
});

app.MapGet("/api/posts/search", async (
    ClaimsPrincipal principal,
    HttpRequest httpRequest,
    IHttpClientFactory httpClientFactory,
    ILoggerFactory loggerFactory,
    SocialDbContext dbContext,
    string? q,
    int? page,
    int? pageSize,
    CancellationToken ct) =>
{
    const int maxSearchQueryLength = 100;
    const int defaultSearchPageSize = 10;
    const int maxSearchPageSize = 50;
    const int maxSearchPage = 1000;

    var trimmedQuery = q?.Trim() ?? string.Empty;
    var normalizedPage = Math.Clamp(page ?? 1, 1, maxSearchPage);
    var normalizedPageSize = Math.Clamp(pageSize ?? defaultSearchPageSize, 1, maxSearchPageSize);

    if (trimmedQuery.Length > maxSearchQueryLength)
    {
        return Results.BadRequest(new ApiErrorResponse(
            "invalid_search_query",
            $"Search query must be {maxSearchQueryLength} characters or fewer.",
            DateTimeOffset.UtcNow));
    }

    if (string.IsNullOrEmpty(trimmedQuery))
    {
        return Results.Ok(new PostSearchResponse(
            string.Empty,
            Array.Empty<PostResponse>(),
            0,
            normalizedPage,
            normalizedPageSize,
            false));
    }

    var termLower = trimmedQuery.ToLowerInvariant();
    var currentUserId = ExtractUserIdentity(principal)?.UserId;

    var query = dbContext.Posts
        .AsNoTracking()
        .Where(p => p.Content.ToLower().Contains(termLower));

    if (currentUserId is null)
    {
        query = query.Where(p => p.Audience == PostAudience.Public);
    }
    else
    {
        var logger = loggerFactory.CreateLogger("PostSearchAuthorization");
        var friendIds = await GetFriendIdsAsync(httpRequest, httpClientFactory, logger, ct);
        query = query.Where(p =>
            p.Audience == PostAudience.Public ||
            p.AuthorId == currentUserId.Value ||
            (p.Audience == PostAudience.Friends && friendIds.Contains(p.AuthorId)));
    }

    var totalCount = await query.CountAsync(ct);
    var skip = (normalizedPage - 1) * normalizedPageSize;

    var postEntities = totalCount == 0 || skip >= totalCount
        ? new List<PostEntity>()
        : await query
            .OrderByDescending(p => p.CreatedAtUtc)
            .ThenByDescending(p => p.Id)
            .Skip(skip)
            .Take(normalizedPageSize)
            .ToListAsync(ct);

    var posts = await EnrichPostsAsync(postEntities, currentUserId, dbContext, ct);
    var hasMore = (long)skip + posts.Count < totalCount;

    return Results.Ok(new PostSearchResponse(
        trimmedQuery,
        posts,
        totalCount,
        normalizedPage,
        normalizedPageSize,
        hasMore));
});

app.MapGet("/api/posts/{id:guid}", async (
    Guid id,
    ClaimsPrincipal principal,
    HttpRequest httpRequest,
    IHttpClientFactory httpClientFactory,
    ILoggerFactory loggerFactory,
    SocialDbContext dbContext,
    CancellationToken ct) =>
{
    var post = await dbContext.Posts
        .AsNoTracking()
        .FirstOrDefaultAsync(p => p.Id == id, ct);

    if (post is null)
    {
        return Results.NotFound(new ApiErrorResponse("post_not_found", "Post was not found.", DateTimeOffset.UtcNow));
    }

    var currentUserId = ExtractUserIdentity(principal)?.UserId;
    var logger = loggerFactory.CreateLogger("PostAuthorization");
    if (!await CanAccessPostAsync(post, currentUserId, httpRequest, httpClientFactory, logger, ct))
    {
        return Results.Json(
            new ApiErrorResponse("forbidden", "You do not have permission to view this post.", DateTimeOffset.UtcNow),
            statusCode: StatusCodes.Status403Forbidden);
    }

    var commentCount = await dbContext.Comments.CountAsync(c => c.PostId == id, ct);
    var likeCount = await dbContext.PostLikes.AsNoTracking().CountAsync(l => l.PostId == id, ct);
    var isLiked = currentUserId is not null && await dbContext.PostLikes
        .AsNoTracking()
        .AnyAsync(l => l.PostId == id && l.UserId == currentUserId.Value, ct);

    return Results.Ok(ToPostResponse(post, commentCount, likeCount, isLiked));
});

app.MapPost("/api/posts", async (CreatePostRequest request, ClaimsPrincipal principal, SocialDbContext dbContext, CancellationToken ct) =>
{
    var identity = ExtractUserIdentity(principal);
    if (identity is null)
    {
        return Results.Unauthorized();
    }

    var validationError = ValidatePostContent(request.Content);
    if (validationError is not null)
    {
        return Results.BadRequest(new ApiErrorResponse("validation_error", validationError, DateTimeOffset.UtcNow));
    }

    if (!Enum.IsDefined(request.Audience))
    {
        return Results.BadRequest(new ApiErrorResponse("validation_error", "Invalid post audience.", DateTimeOffset.UtcNow));
    }

    var now = DateTimeOffset.UtcNow;
    var post = new PostEntity
    {
        Id = Guid.NewGuid(),
        AuthorId = identity.UserId,
        AuthorUsername = identity.Username,
        AuthorDisplayName = identity.DisplayName,
        Content = request.Content.Trim(),
        Audience = request.Audience,
        CreatedAtUtc = now,
        UpdatedAtUtc = now
    };

    dbContext.Posts.Add(post);
    await dbContext.SaveChangesAsync(ct);

    return Results.Created($"/api/posts/{post.Id}", ToPostResponse(post));
}).RequireAuthorization();

app.MapPut("/api/posts/{id:guid}", async (Guid id, UpdatePostRequest request, ClaimsPrincipal principal, SocialDbContext dbContext, CancellationToken ct) =>
{
    var identity = ExtractUserIdentity(principal);
    if (identity is null)
    {
        return Results.Unauthorized();
    }

    var post = await dbContext.Posts.FirstOrDefaultAsync(p => p.Id == id, ct);
    if (post is null)
    {
        return Results.NotFound(new ApiErrorResponse("post_not_found", "Post was not found.", DateTimeOffset.UtcNow));
    }

    if (post.AuthorId != identity.UserId)
    {
        return Results.Json(
            new ApiErrorResponse("forbidden", "You can only edit your own posts.", DateTimeOffset.UtcNow),
            statusCode: StatusCodes.Status403Forbidden);
    }

    var validationError = ValidatePostContent(request.Content);
    if (validationError is not null)
    {
        return Results.BadRequest(new ApiErrorResponse("validation_error", validationError, DateTimeOffset.UtcNow));
    }

    if (request.Audience.HasValue && !Enum.IsDefined(request.Audience.Value))
    {
        return Results.BadRequest(new ApiErrorResponse("validation_error", "Invalid post audience.", DateTimeOffset.UtcNow));
    }

    post.Content = request.Content.Trim();
    if (request.Audience.HasValue)
    {
        post.Audience = request.Audience.Value;
    }
    post.UpdatedAtUtc = DateTimeOffset.UtcNow;
    await dbContext.SaveChangesAsync(ct);

    var commentCount = await dbContext.Comments.CountAsync(c => c.PostId == id, ct);
    var likeCount = await dbContext.PostLikes.AsNoTracking().CountAsync(l => l.PostId == id, ct);
    var isLiked = await dbContext.PostLikes.AsNoTracking().AnyAsync(l => l.PostId == id && l.UserId == identity.UserId, ct);

    return Results.Ok(ToPostResponse(post, commentCount, likeCount, isLiked));
}).RequireAuthorization();

app.MapDelete("/api/posts/{id:guid}", async (Guid id, ClaimsPrincipal principal, SocialDbContext dbContext, CancellationToken ct) =>
{
    var identity = ExtractUserIdentity(principal);
    if (identity is null)
    {
        return Results.Unauthorized();
    }

    var post = await dbContext.Posts.FirstOrDefaultAsync(p => p.Id == id, ct);
    if (post is null)
    {
        return Results.NotFound(new ApiErrorResponse("post_not_found", "Post was not found.", DateTimeOffset.UtcNow));
    }

    if (post.AuthorId != identity.UserId)
    {
        return Results.Json(
            new ApiErrorResponse("forbidden", "You can only delete your own posts.", DateTimeOffset.UtcNow),
            statusCode: StatusCodes.Status403Forbidden);
    }

    var relatedComments = await dbContext.Comments.Where(c => c.PostId == id).ToListAsync(ct);
    if (relatedComments.Count > 0)
    {
        dbContext.Comments.RemoveRange(relatedComments);
    }

    var relatedNotifications = await dbContext.Notifications.Where(n => n.PostId == id).ToListAsync(ct);
    if (relatedNotifications.Count > 0)
    {
        dbContext.Notifications.RemoveRange(relatedNotifications);
    }

    dbContext.Posts.Remove(post);
    await dbContext.SaveChangesAsync(ct);

    return Results.NoContent();
}).RequireAuthorization();

app.MapGet("/api/posts/{id:guid}/comments", async (
    Guid id,
    ClaimsPrincipal principal,
    HttpRequest httpRequest,
    IHttpClientFactory httpClientFactory,
    ILoggerFactory loggerFactory,
    SocialDbContext dbContext,
    CancellationToken ct) =>
{
    var post = await dbContext.Posts.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);
    if (post is null)
    {
        return Results.NotFound(new ApiErrorResponse("post_not_found", "Post was not found.", DateTimeOffset.UtcNow));
    }

    var currentUserId = ExtractUserIdentity(principal)?.UserId;
    var logger = loggerFactory.CreateLogger("PostAuthorization");
    if (!await CanAccessPostAsync(post, currentUserId, httpRequest, httpClientFactory, logger, ct))
    {
        return Results.Json(
            new ApiErrorResponse("forbidden", "You do not have permission to view comments on this post.", DateTimeOffset.UtcNow),
            statusCode: StatusCodes.Status403Forbidden);
    }

    var commentEntities = await dbContext.Comments
        .AsNoTracking()
        .Where(c => c.PostId == id)
        .OrderBy(c => c.CreatedAtUtc)
        .ThenBy(c => c.Id)
        .ToListAsync(ct);

    var comments = commentEntities.Select(ToCommentResponse).ToList();
    return Results.Ok(new CommentListResponse(comments, comments.Count));
});

app.MapPost("/api/posts/{id:guid}/comments", async (
    Guid id,
    CreateCommentRequest request,
    ClaimsPrincipal principal,
    HttpRequest httpRequest,
    IHttpClientFactory httpClientFactory,
    ILoggerFactory loggerFactory,
    SocialDbContext dbContext,
    CancellationToken ct) =>
{
    var identity = ExtractUserIdentity(principal);
    if (identity is null)
    {
        return Results.Unauthorized();
    }

    var post = await dbContext.Posts.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);
    if (post is null)
    {
        return Results.NotFound(new ApiErrorResponse("post_not_found", "Post was not found.", DateTimeOffset.UtcNow));
    }

    var logger = loggerFactory.CreateLogger("PostAuthorization");
    if (!await CanAccessPostAsync(post, identity.UserId, httpRequest, httpClientFactory, logger, ct))
    {
        return Results.Json(
            new ApiErrorResponse("forbidden", "You do not have permission to comment on this post.", DateTimeOffset.UtcNow),
            statusCode: StatusCodes.Status403Forbidden);
    }

    var validationError = ValidateCommentContent(request.Content);
    if (validationError is not null)
    {
        return Results.BadRequest(new ApiErrorResponse("validation_error", validationError, DateTimeOffset.UtcNow));
    }

    var now = DateTimeOffset.UtcNow;
    var comment = new CommentEntity
    {
        Id = Guid.NewGuid(),
        PostId = id,
        AuthorId = identity.UserId,
        AuthorUsername = identity.Username,
        AuthorDisplayName = identity.DisplayName,
        Content = request.Content.Trim(),
        CreatedAtUtc = now
    };

    dbContext.Comments.Add(comment);

    if (post.AuthorId != identity.UserId)
    {
        dbContext.Notifications.Add(new NotificationEntity
        {
            Id = Guid.NewGuid(),
            RecipientUserId = post.AuthorId,
            ActorUserId = identity.UserId,
            ActorUsername = identity.Username,
            ActorDisplayName = identity.DisplayName,
            PostId = id,
            CommentId = comment.Id,
            Type = "comment",
            Message = $"{identity.DisplayName} commented on your post.",
            IsRead = false,
            CreatedAtUtc = now
        });
    }

    await dbContext.SaveChangesAsync(ct);
    return Results.Created($"/api/posts/{id}/comments/{comment.Id}", ToCommentResponse(comment));
}).RequireAuthorization();

app.MapGet("/api/notifications", async (ClaimsPrincipal principal, SocialDbContext dbContext, CancellationToken ct) =>
{
    var identity = ExtractUserIdentity(principal);
    if (identity is null)
    {
        return Results.Unauthorized();
    }

    var notificationEntities = await dbContext.Notifications
        .AsNoTracking()
        .Where(n => n.RecipientUserId == identity.UserId)
        .OrderByDescending(n => n.CreatedAtUtc)
        .ThenByDescending(n => n.Id)
        .ToListAsync(ct);

    var notifications = notificationEntities.Select(ToNotificationResponse).ToList();
    var unreadCount = notifications.Count(n => !n.IsRead);

    return Results.Ok(new NotificationListResponse(notifications, notifications.Count, unreadCount));
}).RequireAuthorization();

app.MapPost("/api/notifications/{id:guid}/read", async (Guid id, ClaimsPrincipal principal, SocialDbContext dbContext, CancellationToken ct) =>
{
    var identity = ExtractUserIdentity(principal);
    if (identity is null)
    {
        return Results.Unauthorized();
    }

    var notification = await dbContext.Notifications.FirstOrDefaultAsync(n => n.Id == id, ct);
    if (notification is null)
    {
        return Results.NotFound(new ApiErrorResponse("notification_not_found", "Notification was not found.", DateTimeOffset.UtcNow));
    }

    if (notification.RecipientUserId != identity.UserId)
    {
        return Results.Json(
            new ApiErrorResponse("forbidden", "You can only access your own notifications.", DateTimeOffset.UtcNow),
            statusCode: StatusCodes.Status403Forbidden);
    }

    if (!notification.IsRead)
    {
        notification.IsRead = true;
        await dbContext.SaveChangesAsync(ct);
    }

    return Results.Ok(ToNotificationResponse(notification));
}).RequireAuthorization();

var likeLocks = new ConcurrentDictionary<(Guid PostId, Guid UserId), SemaphoreSlim>();

app.MapPost("/api/posts/{id:guid}/like", async (
    Guid id,
    ClaimsPrincipal principal,
    HttpRequest httpRequest,
    IHttpClientFactory httpClientFactory,
    ILoggerFactory loggerFactory,
    SocialDbContext dbContext,
    CancellationToken ct) =>
{
    var identity = ExtractUserIdentity(principal);
    if (identity is null)
    {
        return Results.Unauthorized();
    }

    var post = await dbContext.Posts.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);
    if (post is null)
    {
        return Results.NotFound(new ApiErrorResponse("post_not_found", "Post was not found.", DateTimeOffset.UtcNow));
    }

    var logger = loggerFactory.CreateLogger("PostAuthorization");
    if (!await CanAccessPostAsync(post, identity.UserId, httpRequest, httpClientFactory, logger, ct))
    {
        return Results.Json(
            new ApiErrorResponse("forbidden", "You do not have permission to like this post.", DateTimeOffset.UtcNow),
            statusCode: StatusCodes.Status403Forbidden);
    }

    var likeLock = likeLocks.GetOrAdd((id, identity.UserId), _ => new SemaphoreSlim(1, 1));
    await likeLock.WaitAsync(ct);
    try
    {
        var alreadyLiked = await dbContext.PostLikes
            .AsNoTracking()
            .AnyAsync(l => l.PostId == id && l.UserId == identity.UserId, ct);

        if (!alreadyLiked)
        {
            var like = new PostLikeEntity
            {
                Id = Guid.NewGuid(),
                PostId = id,
                UserId = identity.UserId,
                CreatedAtUtc = DateTimeOffset.UtcNow
            };
            dbContext.PostLikes.Add(like);

            try
            {
                await dbContext.SaveChangesAsync(ct);
            }
            catch (DbUpdateException)
            {
                // Concurrent like request for the same (PostId, UserId) pair: treat as idempotent.
                dbContext.Entry(like).State = EntityState.Detached;
            }
        }
    }
    finally
    {
        likeLock.Release();
    }

    var likeCount = await dbContext.PostLikes.AsNoTracking().CountAsync(l => l.PostId == id, ct);
    return Results.Ok(new PostLikeResponse(id, likeCount, true));
}).RequireAuthorization();

app.MapDelete("/api/posts/{id:guid}/like", async (
    Guid id,
    ClaimsPrincipal principal,
    HttpRequest httpRequest,
    IHttpClientFactory httpClientFactory,
    ILoggerFactory loggerFactory,
    SocialDbContext dbContext,
    CancellationToken ct) =>
{
    var identity = ExtractUserIdentity(principal);
    if (identity is null)
    {
        return Results.Unauthorized();
    }

    var post = await dbContext.Posts.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);
    if (post is null)
    {
        return Results.NotFound(new ApiErrorResponse("post_not_found", "Post was not found.", DateTimeOffset.UtcNow));
    }

    var logger = loggerFactory.CreateLogger("PostAuthorization");
    if (!await CanAccessPostAsync(post, identity.UserId, httpRequest, httpClientFactory, logger, ct))
    {
        return Results.Json(
            new ApiErrorResponse("forbidden", "You do not have permission to unlike this post.", DateTimeOffset.UtcNow),
            statusCode: StatusCodes.Status403Forbidden);
    }

    var likeLock = likeLocks.GetOrAdd((id, identity.UserId), _ => new SemaphoreSlim(1, 1));
    await likeLock.WaitAsync(ct);
    try
    {
        var existingLike = await dbContext.PostLikes
            .FirstOrDefaultAsync(l => l.PostId == id && l.UserId == identity.UserId, ct);

        if (existingLike is not null)
        {
            dbContext.PostLikes.Remove(existingLike);
            try
            {
                await dbContext.SaveChangesAsync(ct);
            }
            catch (DbUpdateConcurrencyException)
            {
                // Concurrent unlike request already removed the row.
                dbContext.Entry(existingLike).State = EntityState.Detached;
            }
        }
    }
    finally
    {
        likeLock.Release();
    }

    var likeCount = await dbContext.PostLikes.AsNoTracking().CountAsync(l => l.PostId == id, ct);
    return Results.Ok(new PostLikeResponse(id, likeCount, false));
}).RequireAuthorization();

app.Run();

static UserIdentityDescriptor? ExtractUserIdentity(ClaimsPrincipal principal)
{
    var sub = principal.FindFirstValue(JwtRegisteredClaimNames.Sub)
        ?? principal.FindFirstValue(ClaimTypes.NameIdentifier);
    if (!Guid.TryParse(sub, out var userId))
    {
        return null;
    }

    var username = principal.FindFirstValue(JwtRegisteredClaimNames.UniqueName)
        ?? principal.Identity?.Name
        ?? string.Empty;
    var displayName = principal.FindFirstValue("display_name") ?? username;

    return new UserIdentityDescriptor(userId, username, displayName);
}

static string? ValidatePostContent(string? content)
{
    if (string.IsNullOrWhiteSpace(content))
    {
        return "Post content is required.";
    }

    if (content.Trim().Length > 2000)
    {
        return "Post content must be 2000 characters or fewer.";
    }

    return null;
}

static string? ValidateCommentContent(string? content)
{
    if (string.IsNullOrWhiteSpace(content))
    {
        return "Comment content is required.";
    }

    if (content.Trim().Length > 1000)
    {
        return "Comment content must be 1000 characters or fewer.";
    }

    return null;
}

static async Task<List<PostResponse>> EnrichPostsAsync(
    IReadOnlyList<PostEntity> postEntities,
    Guid? currentUserId,
    SocialDbContext dbContext,
    CancellationToken ct)
{
    if (postEntities.Count == 0)
    {
        return new List<PostResponse>();
    }

    var postIds = postEntities.Select(p => p.Id).ToList();
    var commentCounts = await dbContext.Comments
        .AsNoTracking()
        .Where(c => postIds.Contains(c.PostId))
        .GroupBy(c => c.PostId)
        .Select(g => new { PostId = g.Key, Count = g.Count() })
        .ToDictionaryAsync(x => x.PostId, x => x.Count, ct);

    var likeCounts = await dbContext.PostLikes
        .AsNoTracking()
        .Where(l => postIds.Contains(l.PostId))
        .GroupBy(l => l.PostId)
        .Select(g => new { PostId = g.Key, Count = g.Count() })
        .ToDictionaryAsync(x => x.PostId, x => x.Count, ct);

    var likedPostIds = currentUserId is null
        ? new HashSet<Guid>()
        : (await dbContext.PostLikes
            .AsNoTracking()
            .Where(l => postIds.Contains(l.PostId) && l.UserId == currentUserId.Value)
            .Select(l => l.PostId)
            .ToListAsync(ct))
            .ToHashSet();

    return postEntities
        .Select(p => ToPostResponse(
            p,
            commentCounts.GetValueOrDefault(p.Id, 0),
            likeCounts.GetValueOrDefault(p.Id),
            likedPostIds.Contains(p.Id)))
        .ToList();
}

static PostResponse ToPostResponse(PostEntity post, int commentCount = 0, int likeCount = 0, bool isLikedByCurrentUser = false) =>
    new(
        post.Id,
        post.AuthorId,
        post.AuthorUsername,
        post.AuthorDisplayName,
        post.Content,
        post.CreatedAtUtc,
        post.UpdatedAtUtc,
        post.UpdatedAtUtc > post.CreatedAtUtc,
        commentCount,
        likeCount,
        isLikedByCurrentUser,
        post.Audience);

static CommentResponse ToCommentResponse(CommentEntity comment) =>
    new(
        comment.Id,
        comment.PostId,
        comment.AuthorId,
        comment.AuthorUsername,
        comment.AuthorDisplayName,
        comment.Content,
        comment.CreatedAtUtc);

static NotificationResponse ToNotificationResponse(NotificationEntity notification) =>
    new(
        notification.Id,
        notification.RecipientUserId,
        notification.ActorUserId,
        notification.ActorUsername,
        notification.ActorDisplayName,
        notification.PostId,
        notification.CommentId,
        notification.Type,
        notification.Message,
        notification.IsRead,
        notification.CreatedAtUtc);

static async Task InitializeDatabaseSafelyAsync(WebApplication app)
{
    var autoInit = app.Configuration.GetValue("Database:InitializeOnStartup", true);
    if (!autoInit)
    {
        return;
    }

    using var scope = app.Services.CreateScope();
    var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("SocialStartup");
    var dbContext = scope.ServiceProvider.GetRequiredService<SocialDbContext>();

    try
    {
        await dbContext.Database.EnsureCreatedAsync();

        if (dbContext.Database.IsNpgsql())
        {
            await dbContext.Database.ExecuteSqlRawAsync(
                """
                ALTER TABLE social.notifications ALTER COLUMN "PostId" DROP NOT NULL;
                ALTER TABLE social.notifications ALTER COLUMN "CommentId" DROP NOT NULL;
                ALTER TABLE social.posts ADD COLUMN IF NOT EXISTS "Audience" character varying(32) NOT NULL DEFAULT 'Public';
                """);
        }

        var existing = await dbContext.ServiceStateRecords.FirstOrDefaultAsync();
        var now = DateTimeOffset.UtcNow;
        if (existing is null)
        {
            dbContext.ServiceStateRecords.Add(new SocialServiceState
            {
                Id = Guid.NewGuid(),
                ServiceName = serviceName,
                SchemaVersion = "task-001",
                InitializedAtUtc = now,
                LastVerifiedAtUtc = now
            });
        }
        else
        {
            existing.LastVerifiedAtUtc = now;
        }

        await dbContext.SaveChangesAsync();
    }
    catch (Exception ex)
    {
        // Keep HTTP liveness and health endpoints reachable even when DB is temporarily unavailable.
        logger.LogWarning(ex, "Social database initialization could not complete during startup.");
    }
}

static async Task<IResult> BuildHealthResponseAsync(
    SocialDbContext dbContext,
    CancellationToken cancellationToken)
{
    var dbInfo = await CheckDatabaseAsync(dbContext, cancellationToken);
    var status = dbInfo.Connected ? "Healthy" : "Unhealthy";
    var payload = new ServiceHealthResponse(serviceName, status, DateTimeOffset.UtcNow, dbInfo);

    return dbInfo.Connected
        ? Results.Ok(payload)
        : Results.Json(payload, statusCode: StatusCodes.Status503ServiceUnavailable);
}

static async Task<IResult> BuildStatusResponseAsync(
    SocialDbContext dbContext,
    IHostEnvironment environment,
    IConfiguration configuration,
    CancellationToken cancellationToken)
{
    var dbInfo = await CheckDatabaseAsync(dbContext, cancellationToken);
    long recordCount = 0;
    if (dbInfo.Connected)
    {
        recordCount = await dbContext.ServiceStateRecords.LongCountAsync(cancellationToken);
    }

    var jwtIssuer = configuration["Jwt:Issuer"];
    var jwtAudience = configuration["Jwt:Audience"];
    var authReady = !string.IsNullOrWhiteSpace(jwtIssuer) && !string.IsNullOrWhiteSpace(jwtAudience);

    var payload = new ServiceStatusResponse(
        Service: serviceName,
        Version: serviceVersion,
        Environment: environment.EnvironmentName,
        Status: dbInfo.Connected ? "Healthy" : "Degraded",
        TimestampUtc: DateTimeOffset.UtcNow,
        Database: dbInfo,
        FoundationRecordCount: recordCount,
        AuthConfigurationReady: authReady);

    return Results.Ok(payload);
}

static async Task<DatabaseHealthInfo> CheckDatabaseAsync(
    SocialDbContext dbContext,
    CancellationToken cancellationToken)
{
    var provider = dbContext.Database.ProviderName ?? "Unknown";
    var databaseName = dbContext.Database.IsRelational()
        ? dbContext.Database.GetDbConnection().Database
        : "InMemory";

    try
    {
        var connected = await dbContext.Database.CanConnectAsync(cancellationToken);
        return new DatabaseHealthInfo(
            Connected: connected,
            Provider: provider,
            DatabaseName: databaseName,
            Message: connected ? "Connected" : "Unable to connect");
    }
    catch (Exception ex)
    {
        return new DatabaseHealthInfo(
            Connected: false,
            Provider: provider,
            DatabaseName: databaseName,
            Message: ex.Message);
    }
}

static async Task<bool> CanAccessPostAsync(
    PostEntity post,
    Guid? currentUserId,
    HttpRequest httpRequest,
    IHttpClientFactory httpClientFactory,
    ILogger logger,
    CancellationToken ct)
{
    if (post.Audience == PostAudience.Public)
    {
        return true;
    }

    if (currentUserId is null)
    {
        return false;
    }

    if (post.AuthorId == currentUserId.Value)
    {
        return true;
    }

    if (post.Audience == PostAudience.OnlyMe)
    {
        return false;
    }

    var friendIds = await GetFriendIdsAsync(httpRequest, httpClientFactory, logger, ct);
    return friendIds.Contains(post.AuthorId);
}

static async Task<HashSet<Guid>> GetFriendIdsAsync(
    HttpRequest httpRequest,
    IHttpClientFactory httpClientFactory,
    ILogger logger,
    CancellationToken ct)
{
    var authHeader = httpRequest.Headers.Authorization.FirstOrDefault();
    if (string.IsNullOrWhiteSpace(authHeader))
    {
        return [];
    }

    var client = httpClientFactory.CreateClient("IdentityService");
    if (client.BaseAddress is null)
    {
        logger.LogWarning("IdentityService:BaseUrl is not configured; failing closed for friend-restricted posts.");
        return [];
    }

    try
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/friends");
        request.Headers.TryAddWithoutValidation("Authorization", authHeader);
        using var response = await client.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode)
        {
            logger.LogWarning("IdentityService /api/friends returned {StatusCode}; failing closed.", response.StatusCode);
            return [];
        }

        var friendList = await response.Content.ReadFromJsonAsync<FriendListResponse>(cancellationToken: ct);
        return friendList?.Friends.Select(f => f.UserId).ToHashSet() ?? [];
    }
    catch (Exception ex)
    {
        logger.LogWarning(ex, "Failed to query IdentityService /api/friends; failing closed.");
        return [];
    }
}

static string EncodeFeedCursor(DateTimeOffset createdAtUtc, Guid id)
{
    var payload = $"{createdAtUtc.UtcTicks}|{id:N}";
    return Convert.ToBase64String(Encoding.UTF8.GetBytes(payload))
        .TrimEnd('=')
        .Replace('+', '-')
        .Replace('/', '_');
}

static bool TryDecodeFeedCursor(string cursor, out DateTimeOffset createdAtUtc, out Guid id)
{
    createdAtUtc = default;
    id = default;

    if (string.IsNullOrWhiteSpace(cursor))
    {
        return false;
    }

    try
    {
        var base64 = cursor.Replace('-', '+').Replace('_', '/');
        switch (base64.Length % 4)
        {
            case 2:
                base64 += "==";
                break;
            case 3:
                base64 += "=";
                break;
            case 1:
                return false;
        }

        var bytes = Convert.FromBase64String(base64);
        var payload = Encoding.UTF8.GetString(bytes);
        var parts = payload.Split('|');
        if (parts.Length != 2)
        {
            return false;
        }

        if (!long.TryParse(parts[0], out var ticks) || ticks < DateTimeOffset.MinValue.UtcTicks || ticks > DateTimeOffset.MaxValue.UtcTicks)
        {
            return false;
        }

        if (!Guid.TryParseExact(parts[1], "N", out id))
        {
            return false;
        }

        createdAtUtc = new DateTimeOffset(ticks, TimeSpan.Zero);
        return true;
    }
    catch
    {
        return false;
    }
}

namespace SocialService
{
    public sealed class SocialServiceEntryPoint { }
}
