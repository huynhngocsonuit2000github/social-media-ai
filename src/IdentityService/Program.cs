using System.Collections.Concurrent;
using System.IdentityModel.Tokens.Jwt;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using IdentityService.Data;
using IdentityService.Health;
using IdentityService.Options;
using IdentityService.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using SocialMedia.Contracts;

var builder = WebApplication.CreateBuilder(args);

const string serviceName = "identity-service";
const string serviceVersion = "1.0.0-foundation";

builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection(JwtOptions.SectionName));
builder.Services.AddSingleton<PasswordHashingService>();
builder.Services.AddSingleton<JwtTokenService>();
builder.Services.AddHttpClient("SocialService", client =>
{
    var socialBaseUrl = builder.Configuration["SocialService:BaseUrl"];
    if (!string.IsNullOrWhiteSpace(socialBaseUrl))
    {
        client.BaseAddress = new Uri(socialBaseUrl, UriKind.Absolute);
    }
    client.Timeout = TimeSpan.FromSeconds(3);
});

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        var jwtSection = builder.Configuration.GetSection(JwtOptions.SectionName);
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

builder.Services.AddDbContext<IdentityDbContext>((serviceProvider, options) =>
{
    var configuration = serviceProvider.GetRequiredService<IConfiguration>();
    var databaseProvider = configuration["Database:Provider"] ?? "PostgreSQL";
    if (string.Equals(databaseProvider, "InMemory", StringComparison.OrdinalIgnoreCase))
    {
        var inMemoryName = configuration["Database:InMemoryName"] ?? "identity-foundation-db";
        options.UseInMemoryDatabase(inMemoryName);
        return;
    }

    var configuredConnection = configuration.GetConnectionString("DefaultConnection");
    var connectionString = string.IsNullOrWhiteSpace(configuredConnection)
        ? "Host=localhost;Port=5433;Database=identity_db;Username=identity_user"
        : configuredConnection;
    options.UseNpgsql(connectionString);
});

builder.Services
    .AddHealthChecks()
    .AddCheck("self", () => HealthCheckResult.Healthy(), tags: ["live"])
    .AddCheck<IdentityDatabaseHealthCheck>("database", tags: ["ready"]);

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
app.MapGet("/api/identity/health", BuildHealthResponseAsync);
app.MapGet("/api/identity/status", BuildStatusResponseAsync);

app.MapPost("/api/auth/register", RegisterAsync);
app.MapPost("/api/auth/login", LoginAsync);
app.MapPost("/api/auth/logout", Logout).RequireAuthorization();
app.MapGet("/api/auth/me", GetCurrentUserAsync).RequireAuthorization();
app.MapGet("/api/users/me", GetCurrentUserAsync).RequireAuthorization();
app.MapGet("/api/users/search", SearchUsersAsync);
app.MapGet("/api/users/{id:guid}", GetUserByIdAsync);
app.MapPut("/api/users/me", UpdateCurrentUserAsync).RequireAuthorization();
app.MapPut("/api/users/{id:guid}", UpdateUserByIdAsync).RequireAuthorization();

app.MapGet("/api/friends", GetFriendsAsync).RequireAuthorization();
app.MapGet("/api/friends/requests", GetPendingFriendRequestsAsync).RequireAuthorization();
app.MapGet("/api/friends/status/{targetUserId:guid}", GetFriendshipStatusAsync).RequireAuthorization();
app.MapPost("/api/friends/requests/{targetUserId:guid}", SendFriendRequestAsync).RequireAuthorization();
app.MapPost("/api/friends/requests/{targetUserId:guid}/accept", AcceptFriendRequestAsync).RequireAuthorization();
app.MapPost("/api/friends/requests/{targetUserId:guid}/reject", RejectFriendRequestAsync).RequireAuthorization();
app.MapPost("/api/friends/requests/{targetUserId:guid}/cancel", CancelFriendRequestAsync).RequireAuthorization();
app.MapDelete("/api/friends/{targetUserId:guid}", UnfriendAsync).RequireAuthorization();
app.MapGet("/api/identity/users/{userId:guid}/friends", GetUserFriendIdsForServiceAsync);

app.Run();

static async Task InitializeDatabaseSafelyAsync(WebApplication app)
{
    var autoInit = app.Configuration.GetValue("Database:InitializeOnStartup", true);
    if (!autoInit)
    {
        return;
    }

    using var scope = app.Services.CreateScope();
    var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("IdentityStartup");
    var dbContext = scope.ServiceProvider.GetRequiredService<IdentityDbContext>();

    try
    {
        await dbContext.Database.EnsureCreatedAsync();

        if (dbContext.Database.IsNpgsql())
        {
            await dbContext.Database.ExecuteSqlRawAsync(
                """
                ALTER TABLE identity.users ADD COLUMN IF NOT EXISTS "CoverUrl" character varying(500);
                ALTER TABLE identity.users ADD COLUMN IF NOT EXISTS "Bio" character varying(500);
                CREATE INDEX IF NOT EXISTS "IX_users_DisplayName" ON identity.users ("DisplayName");
                CREATE TABLE IF NOT EXISTS identity.friendships (
                    "Id" uuid NOT NULL PRIMARY KEY,
                    "LowUserId" uuid NOT NULL,
                    "HighUserId" uuid NOT NULL,
                    "RequesterId" uuid NOT NULL,
                    "RecipientId" uuid NOT NULL,
                    "Status" character varying(32) NOT NULL,
                    "CreatedAtUtc" timestamp with time zone NOT NULL,
                    "UpdatedAtUtc" timestamp with time zone NOT NULL,
                    "AcceptedAtUtc" timestamp with time zone NULL
                );
                CREATE UNIQUE INDEX IF NOT EXISTS "IX_friendships_LowUserId_HighUserId" ON identity.friendships ("LowUserId", "HighUserId");
                CREATE INDEX IF NOT EXISTS "IX_friendships_RequesterId" ON identity.friendships ("RequesterId");
                CREATE INDEX IF NOT EXISTS "IX_friendships_RecipientId" ON identity.friendships ("RecipientId");
                CREATE INDEX IF NOT EXISTS "IX_friendships_Status" ON identity.friendships ("Status");
                """);
        }

        var existing = await dbContext.ServiceStateRecords.FirstOrDefaultAsync();
        var now = DateTimeOffset.UtcNow;
        if (existing is null)
        {
            dbContext.ServiceStateRecords.Add(new IdentityServiceState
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
        logger.LogWarning(ex, "Identity database initialization could not complete during startup.");
    }
}

static async Task<IResult> BuildHealthResponseAsync(
    IdentityDbContext dbContext,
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
    IdentityDbContext dbContext,
    IHostEnvironment environment,
    IOptions<JwtOptions> jwtOptions,
    CancellationToken cancellationToken)
{
    var dbInfo = await CheckDatabaseAsync(dbContext, cancellationToken);
    long recordCount = 0;
    if (dbInfo.Connected)
    {
        recordCount = await dbContext.ServiceStateRecords.LongCountAsync(cancellationToken);
    }

    var payload = new ServiceStatusResponse(
        Service: serviceName,
        Version: serviceVersion,
        Environment: environment.EnvironmentName,
        Status: dbInfo.Connected ? "Healthy" : "Degraded",
        TimestampUtc: DateTimeOffset.UtcNow,
        Database: dbInfo,
        FoundationRecordCount: recordCount,
        AuthConfigurationReady: jwtOptions.Value.IsConfigured);

    return Results.Ok(payload);
}

static async Task<DatabaseHealthInfo> CheckDatabaseAsync(
    IdentityDbContext dbContext,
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

static async Task<IResult> RegisterAsync(
    RegisterRequest request,
    IdentityDbContext dbContext,
    PasswordHashingService passwordHashing,
    JwtTokenService jwtTokenService,
    CancellationToken cancellationToken)
{
    var username = request.Username?.Trim() ?? string.Empty;
    var email = request.Email?.Trim() ?? string.Empty;
    var password = request.Password ?? string.Empty;

    if (string.IsNullOrWhiteSpace(username) || username.Length < 3 || username.Length > 64)
    {
        return Results.BadRequest(new ApiErrorResponse(
            "invalid_username",
            "Username must be between 3 and 64 characters.",
            DateTimeOffset.UtcNow));
    }

    if (string.IsNullOrWhiteSpace(email) || !email.Contains('@') || email.Length > 256)
    {
        return Results.BadRequest(new ApiErrorResponse(
            "invalid_email",
            "A valid email address is required.",
            DateTimeOffset.UtcNow));
    }

    if (password.Length < 6)
    {
        return Results.BadRequest(new ApiErrorResponse(
            "invalid_password",
            "Password must be at least 6 characters.",
            DateTimeOffset.UtcNow));
    }

    var normalizedUsername = username.ToUpperInvariant();
    var normalizedEmail = email.ToUpperInvariant();

    var exists = await dbContext.Users.AnyAsync(
        u => u.NormalizedUsername == normalizedUsername || u.NormalizedEmail == normalizedEmail,
        cancellationToken);

    if (exists)
    {
        return Results.Conflict(new ApiErrorResponse(
            "duplicate_account",
            "An account with that username or email already exists.",
            DateTimeOffset.UtcNow));
    }

    var now = DateTimeOffset.UtcNow;
    var displayName = string.IsNullOrWhiteSpace(request.DisplayName)
        ? username
        : request.DisplayName.Trim();

    var user = new UserAccount
    {
        Id = Guid.NewGuid(),
        Username = username,
        NormalizedUsername = normalizedUsername,
        Email = email,
        NormalizedEmail = normalizedEmail,
        PasswordHash = passwordHashing.HashPassword(password),
        DisplayName = displayName.Length > 100 ? displayName[..100] : displayName,
        AvatarUrl = string.IsNullOrWhiteSpace(request.AvatarUrl) ? null : request.AvatarUrl.Trim(),
        CreatedAtUtc = now,
        UpdatedAtUtc = now
    };

    dbContext.Users.Add(user);
    await dbContext.SaveChangesAsync(cancellationToken);

    var (token, expiresAt) = jwtTokenService.CreateToken(user);
    return Results.Created($"/api/users/{user.Id}", new AuthResponse(token, expiresAt, ToProfileResponse(user)));
}

static async Task<IResult> LoginAsync(
    LoginRequest request,
    IdentityDbContext dbContext,
    PasswordHashingService passwordHashing,
    JwtTokenService jwtTokenService,
    CancellationToken cancellationToken)
{
    var identifier = request.Identifier?.Trim() ?? string.Empty;
    var password = request.Password ?? string.Empty;

    if (string.IsNullOrWhiteSpace(identifier) || string.IsNullOrWhiteSpace(password))
    {
        return Results.Json(
            new ApiErrorResponse("invalid_credentials", "Invalid username/email or password.", DateTimeOffset.UtcNow),
            statusCode: StatusCodes.Status401Unauthorized);
    }

    var normalized = identifier.ToUpperInvariant();
    var user = await dbContext.Users.FirstOrDefaultAsync(
        u => u.NormalizedUsername == normalized || u.NormalizedEmail == normalized,
        cancellationToken);

    if (user is null || !passwordHashing.VerifyPassword(password, user.PasswordHash))
    {
        return Results.Json(
            new ApiErrorResponse("invalid_credentials", "Invalid username/email or password.", DateTimeOffset.UtcNow),
            statusCode: StatusCodes.Status401Unauthorized);
    }

    var (token, expiresAt) = jwtTokenService.CreateToken(user);
    return Results.Ok(new AuthResponse(token, expiresAt, ToProfileResponse(user)));
}

static IResult Logout()
{
    return Results.Ok(new { message = "Logged out" });
}

static async Task<IResult> GetCurrentUserAsync(
    ClaimsPrincipal principal,
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
{
    if (!TryGetUserId(principal, out var userId))
    {
        return Results.Unauthorized();
    }

    var user = await dbContext.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
    return user is null ? Results.NotFound() : Results.Ok(ToProfileResponse(user));
}

static async Task<IResult> GetUserByIdAsync(
    Guid id,
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
{
    var user = await dbContext.Users.FirstOrDefaultAsync(u => u.Id == id, cancellationToken);
    return user is null ? Results.NotFound() : Results.Ok(ToProfileResponse(user));
}

static async Task<IResult> SearchUsersAsync(
    string? q,
    int? page,
    int? pageSize,
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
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
        return Results.Ok(new UserSearchResponse(
            string.Empty,
            Array.Empty<UserSearchItemResponse>(),
            0,
            normalizedPage,
            normalizedPageSize,
            false));
    }

    var termUpper = trimmedQuery.ToUpperInvariant();
    var termLower = trimmedQuery.ToLowerInvariant();

    var matchingUsers = dbContext.Users
        .AsNoTracking()
        .Where(u =>
            u.NormalizedUsername.Contains(termUpper) ||
            u.DisplayName.ToLower().Contains(termLower) ||
            (u.Bio != null && u.Bio.ToLower().Contains(termLower)));

    var totalCount = await matchingUsers.CountAsync(cancellationToken);
    var skip = (normalizedPage - 1) * normalizedPageSize;

    var users = totalCount == 0 || skip >= totalCount
        ? new List<UserSearchItemResponse>()
        : await matchingUsers
            .OrderBy(u =>
                u.NormalizedUsername == termUpper ? 0 :
                u.NormalizedUsername.StartsWith(termUpper) ? 1 :
                u.DisplayName.ToLower().StartsWith(termLower) ? 2 :
                u.NormalizedUsername.Contains(termUpper) || u.DisplayName.ToLower().Contains(termLower) ? 3 : 4)
            .ThenBy(u => u.NormalizedUsername)
            .ThenBy(u => u.Id)
            .Skip(skip)
            .Take(normalizedPageSize)
            .Select(u => new UserSearchItemResponse(
                u.Id,
                u.Username,
                u.DisplayName,
                u.AvatarUrl,
                u.Bio,
                u.CreatedAtUtc))
            .ToListAsync(cancellationToken);

    var hasMore = (long)skip + users.Count < totalCount;

    return Results.Ok(new UserSearchResponse(
        trimmedQuery,
        users,
        totalCount,
        normalizedPage,
        normalizedPageSize,
        hasMore));
}

static async Task<IResult> UpdateCurrentUserAsync(
    UpdateProfileRequest request,
    ClaimsPrincipal principal,
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
{
    if (!TryGetUserId(principal, out var userId))
    {
        return Results.Unauthorized();
    }

    return await UpdateUserProfileInternalAsync(userId, request, dbContext, cancellationToken);
}

static async Task<IResult> UpdateUserByIdAsync(
    Guid id,
    UpdateProfileRequest request,
    ClaimsPrincipal principal,
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
{
    if (!TryGetUserId(principal, out var authenticatedUserId))
    {
        return Results.Unauthorized();
    }

    if (authenticatedUserId != id)
    {
        return Results.Json(
            new ApiErrorResponse("forbidden", "You cannot edit another user's profile.", DateTimeOffset.UtcNow),
            statusCode: StatusCodes.Status403Forbidden);
    }

    return await UpdateUserProfileInternalAsync(id, request, dbContext, cancellationToken);
}

static async Task<IResult> UpdateUserProfileInternalAsync(
    Guid userId,
    UpdateProfileRequest request,
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
{
    var displayName = request.DisplayName?.Trim() ?? string.Empty;
    if (string.IsNullOrWhiteSpace(displayName) || displayName.Length > 100)
    {
        return Results.BadRequest(new ApiErrorResponse(
            "invalid_display_name",
            "Display name must be between 1 and 100 characters.",
            DateTimeOffset.UtcNow));
    }

    var avatarUrl = string.IsNullOrWhiteSpace(request.AvatarUrl) ? null : request.AvatarUrl.Trim();
    if (avatarUrl is not null && avatarUrl.Length > 500)
    {
        return Results.BadRequest(new ApiErrorResponse(
            "invalid_avatar_url",
            "Avatar URL must be 500 characters or fewer.",
            DateTimeOffset.UtcNow));
    }

    var coverUrl = string.IsNullOrWhiteSpace(request.CoverUrl) ? null : request.CoverUrl.Trim();
    if (coverUrl is not null && coverUrl.Length > 500)
    {
        return Results.BadRequest(new ApiErrorResponse(
            "invalid_cover_url",
            "Cover URL must be 500 characters or fewer.",
            DateTimeOffset.UtcNow));
    }

    var bio = string.IsNullOrWhiteSpace(request.Bio) ? null : request.Bio.Trim();
    if (bio is not null && bio.Length > 500)
    {
        return Results.BadRequest(new ApiErrorResponse(
            "invalid_bio",
            "Bio must be 500 characters or fewer.",
            DateTimeOffset.UtcNow));
    }

    var user = await dbContext.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
    if (user is null)
    {
        return Results.NotFound();
    }

    user.DisplayName = displayName;
    user.AvatarUrl = avatarUrl;
    user.CoverUrl = coverUrl;
    user.Bio = bio;
    user.UpdatedAtUtc = DateTimeOffset.UtcNow;
    await dbContext.SaveChangesAsync(cancellationToken);

    return Results.Ok(ToProfileResponse(user));
}

static bool TryGetUserId(ClaimsPrincipal principal, out Guid userId)
{
    var sub = principal.FindFirstValue(JwtRegisteredClaimNames.Sub)
        ?? principal.FindFirstValue(ClaimTypes.NameIdentifier);
    return Guid.TryParse(sub, out userId);
}

static UserProfileResponse ToProfileResponse(UserAccount user) =>
    new(
        user.Id,
        user.Username,
        user.Email,
        user.DisplayName,
        user.AvatarUrl,
        user.CreatedAtUtc,
        user.UpdatedAtUtc,
        user.CoverUrl,
        user.Bio);

static (Guid LowUserId, Guid HighUserId) CanonicalizePair(Guid userA, Guid userB) =>
    userA.CompareTo(userB) <= 0 ? (userA, userB) : (userB, userA);

static async Task<IResult> GetFriendsAsync(
    ClaimsPrincipal principal,
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
{
    if (!TryGetUserId(principal, out var currentUserId))
    {
        return Results.Unauthorized();
    }

    var friendships = await dbContext.Friendships
        .AsNoTracking()
        .Where(f => f.Status == FriendshipStatus.Accepted &&
                    (f.LowUserId == currentUserId || f.HighUserId == currentUserId))
        .OrderByDescending(f => f.AcceptedAtUtc ?? f.UpdatedAtUtc)
        .ToListAsync(cancellationToken);

    var friendIds = friendships
        .Select(f => f.LowUserId == currentUserId ? f.HighUserId : f.LowUserId)
        .Distinct()
        .ToList();

    var usersById = friendIds.Count == 0
        ? new Dictionary<Guid, UserAccount>()
        : await dbContext.Users
            .AsNoTracking()
            .Where(u => friendIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, cancellationToken);

    var friends = new List<FriendUserResponse>(friendships.Count);
    foreach (var friendship in friendships)
    {
        var otherId = friendship.LowUserId == currentUserId ? friendship.HighUserId : friendship.LowUserId;
        if (!usersById.TryGetValue(otherId, out var user))
        {
            continue;
        }

        friends.Add(new FriendUserResponse(
            friendship.Id,
            user.Id,
            user.Username,
            user.DisplayName,
            user.AvatarUrl,
            FriendshipStatus.Accepted,
            friendship.CreatedAtUtc,
            friendship.AcceptedAtUtc));
    }

    return Results.Ok(new FriendListResponse(friends, friends.Count));
}

static async Task<IResult> GetPendingFriendRequestsAsync(
    ClaimsPrincipal principal,
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
{
    if (!TryGetUserId(principal, out var currentUserId))
    {
        return Results.Unauthorized();
    }

    var pending = await dbContext.Friendships
        .AsNoTracking()
        .Where(f => f.Status == "Pending" &&
                    (f.RequesterId == currentUserId || f.RecipientId == currentUserId))
        .OrderByDescending(f => f.CreatedAtUtc)
        .ToListAsync(cancellationToken);

    var otherIds = pending
        .Select(f => f.RequesterId == currentUserId ? f.RecipientId : f.RequesterId)
        .Distinct()
        .ToList();

    var usersById = otherIds.Count == 0
        ? new Dictionary<Guid, UserAccount>()
        : await dbContext.Users
            .AsNoTracking()
            .Where(u => otherIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, cancellationToken);

    var incoming = new List<FriendUserResponse>();
    var outgoing = new List<FriendUserResponse>();

    foreach (var friendship in pending)
    {
        var isIncoming = friendship.RecipientId == currentUserId;
        var otherId = isIncoming ? friendship.RequesterId : friendship.RecipientId;
        if (!usersById.TryGetValue(otherId, out var user))
        {
            continue;
        }

        var item = new FriendUserResponse(
            friendship.Id,
            user.Id,
            user.Username,
            user.DisplayName,
            user.AvatarUrl,
            isIncoming ? FriendshipStatus.PendingIncoming : FriendshipStatus.PendingOutgoing,
            friendship.CreatedAtUtc);

        if (isIncoming)
        {
            incoming.Add(item);
        }
        else
        {
            outgoing.Add(item);
        }
    }

    return Results.Ok(new PendingFriendRequestsResponse(incoming, outgoing, incoming.Count, outgoing.Count));
}

static async Task<IResult> GetFriendshipStatusAsync(
    Guid targetUserId,
    ClaimsPrincipal principal,
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
{
    if (!TryGetUserId(principal, out var currentUserId))
    {
        return Results.Unauthorized();
    }

    if (currentUserId == targetUserId)
    {
        return Results.Ok(new FriendshipStatusResponse(targetUserId, FriendshipStatus.None));
    }

    var (lowId, highId) = CanonicalizePair(currentUserId, targetUserId);
    var friendship = await dbContext.Friendships
        .AsNoTracking()
        .FirstOrDefaultAsync(f => f.LowUserId == lowId && f.HighUserId == highId, cancellationToken);

    if (friendship is null)
    {
        return Results.Ok(new FriendshipStatusResponse(targetUserId, FriendshipStatus.None));
    }

    var status = friendship.Status == FriendshipStatus.Accepted
        ? FriendshipStatus.Accepted
        : friendship.RequesterId == currentUserId
            ? FriendshipStatus.PendingOutgoing
            : FriendshipStatus.PendingIncoming;

    return Results.Ok(new FriendshipStatusResponse(
        targetUserId,
        status,
        friendship.Id,
        friendship.CreatedAtUtc,
        friendship.AcceptedAtUtc));
}

static async Task<IResult> SendFriendRequestAsync(
    Guid targetUserId,
    ClaimsPrincipal principal,
    IdentityDbContext dbContext,
    IHttpClientFactory httpClientFactory,
    CancellationToken cancellationToken)
{
    if (!TryGetUserId(principal, out var currentUserId))
    {
        return Results.Unauthorized();
    }

    if (currentUserId == targetUserId)
    {
        return Results.BadRequest(new ApiErrorResponse(
            "self_friend_request",
            "You cannot send a friend request to yourself.",
            DateTimeOffset.UtcNow));
    }

    var currentUser = await dbContext.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == currentUserId, cancellationToken);
    if (currentUser is null)
    {
        return Results.Unauthorized();
    }

    var targetExists = await dbContext.Users.AsNoTracking().AnyAsync(u => u.Id == targetUserId, cancellationToken);
    if (!targetExists)
    {
        return Results.NotFound(new ApiErrorResponse(
            "user_not_found",
            "Target user was not found.",
            DateTimeOffset.UtcNow));
    }

    var pair = CanonicalizePair(currentUserId, targetUserId);
    var pairLock = FriendshipConcurrency.Locks.GetOrAdd(pair, _ => new SemaphoreSlim(1, 1));
    await pairLock.WaitAsync(cancellationToken);
    try
    {
        var existing = await dbContext.Friendships
            .FirstOrDefaultAsync(f => f.LowUserId == pair.LowUserId && f.HighUserId == pair.HighUserId, cancellationToken);

        if (existing is not null)
        {
            if (existing.Status == FriendshipStatus.Accepted)
            {
                return Results.Conflict(new ApiErrorResponse(
                    "already_friends",
                    "You are already friends with this user.",
                    DateTimeOffset.UtcNow));
            }

            if (existing.RequesterId == currentUserId)
            {
                // Idempotent retry by the same sender.
                return Results.Ok(new FriendshipStatusResponse(
                    targetUserId,
                    FriendshipStatus.PendingOutgoing,
                    existing.Id,
                    existing.CreatedAtUtc,
                    existing.AcceptedAtUtc));
            }

            return Results.Conflict(new ApiErrorResponse(
                "incoming_request_pending",
                "This user has already sent you a friend request.",
                DateTimeOffset.UtcNow));
        }

        var now = DateTimeOffset.UtcNow;
        var friendship = new FriendshipEntity
        {
            Id = Guid.NewGuid(),
            LowUserId = pair.LowUserId,
            HighUserId = pair.HighUserId,
            RequesterId = currentUserId,
            RecipientId = targetUserId,
            Status = "Pending",
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };

        dbContext.Friendships.Add(friendship);
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            dbContext.Entry(friendship).State = EntityState.Detached;
            var concurrent = await dbContext.Friendships
                .AsNoTracking()
                .FirstOrDefaultAsync(f => f.LowUserId == pair.LowUserId && f.HighUserId == pair.HighUserId, cancellationToken);
            if (concurrent is not null && concurrent.RequesterId == currentUserId && concurrent.Status == "Pending")
            {
                return Results.Ok(new FriendshipStatusResponse(
                    targetUserId,
                    FriendshipStatus.PendingOutgoing,
                    concurrent.Id,
                    concurrent.CreatedAtUtc));
            }

            return Results.Conflict(new ApiErrorResponse(
                "duplicate_friend_request",
                "A friendship or pending request already exists between these users.",
                DateTimeOffset.UtcNow));
        }

        await SendFriendNotificationSafeAsync(
            httpClientFactory,
            new CreateFriendNotificationRequest(
                targetUserId,
                currentUser.Id,
                currentUser.Username,
                currentUser.DisplayName,
                "friend_request",
                $"{currentUser.DisplayName} sent you a friend request."),
            cancellationToken);

        return Results.Ok(new FriendshipStatusResponse(
            targetUserId,
            FriendshipStatus.PendingOutgoing,
            friendship.Id,
            friendship.CreatedAtUtc));
    }
    finally
    {
        pairLock.Release();
    }
}

static async Task<IResult> AcceptFriendRequestAsync(
    Guid targetUserId,
    ClaimsPrincipal principal,
    IdentityDbContext dbContext,
    IHttpClientFactory httpClientFactory,
    CancellationToken cancellationToken)
{
    if (!TryGetUserId(principal, out var currentUserId))
    {
        return Results.Unauthorized();
    }

    var currentUser = await dbContext.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == currentUserId, cancellationToken);
    if (currentUser is null)
    {
        return Results.Unauthorized();
    }

    var pair = CanonicalizePair(currentUserId, targetUserId);
    var pairLock = FriendshipConcurrency.Locks.GetOrAdd(pair, _ => new SemaphoreSlim(1, 1));
    await pairLock.WaitAsync(cancellationToken);
    try
    {
        var friendship = await dbContext.Friendships
            .FirstOrDefaultAsync(f => f.LowUserId == pair.LowUserId && f.HighUserId == pair.HighUserId, cancellationToken);

        if (friendship is null)
        {
            return Results.NotFound(new ApiErrorResponse(
                "friend_request_not_found",
                "Friend request was not found.",
                DateTimeOffset.UtcNow));
        }

        if (friendship.Status == FriendshipStatus.Accepted)
        {
            return Results.Ok(new FriendshipStatusResponse(
                targetUserId,
                FriendshipStatus.Accepted,
                friendship.Id,
                friendship.CreatedAtUtc,
                friendship.AcceptedAtUtc));
        }

        if (friendship.RecipientId != currentUserId)
        {
            return Results.Json(
                new ApiErrorResponse(
                    "forbidden_friendship_action",
                    "Only the recipient of a friend request can accept it.",
                    DateTimeOffset.UtcNow),
                statusCode: StatusCodes.Status403Forbidden);
        }

        var now = DateTimeOffset.UtcNow;
        friendship.Status = FriendshipStatus.Accepted;
        friendship.AcceptedAtUtc = now;
        friendship.UpdatedAtUtc = now;
        await dbContext.SaveChangesAsync(cancellationToken);

        await SendFriendNotificationSafeAsync(
            httpClientFactory,
            new CreateFriendNotificationRequest(
                targetUserId,
                currentUser.Id,
                currentUser.Username,
                currentUser.DisplayName,
                "friend_accepted",
                $"{currentUser.DisplayName} accepted your friend request."),
            cancellationToken);

        return Results.Ok(new FriendshipStatusResponse(
            targetUserId,
            FriendshipStatus.Accepted,
            friendship.Id,
            friendship.CreatedAtUtc,
            friendship.AcceptedAtUtc));
    }
    finally
    {
        pairLock.Release();
    }
}

static async Task<IResult> RejectFriendRequestAsync(
    Guid targetUserId,
    ClaimsPrincipal principal,
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
{
    if (!TryGetUserId(principal, out var currentUserId))
    {
        return Results.Unauthorized();
    }

    var pair = CanonicalizePair(currentUserId, targetUserId);
    var pairLock = FriendshipConcurrency.Locks.GetOrAdd(pair, _ => new SemaphoreSlim(1, 1));
    await pairLock.WaitAsync(cancellationToken);
    try
    {
        var friendship = await dbContext.Friendships
            .FirstOrDefaultAsync(f => f.LowUserId == pair.LowUserId && f.HighUserId == pair.HighUserId, cancellationToken);

        if (friendship is null)
        {
            return Results.Ok(new FriendshipStatusResponse(targetUserId, FriendshipStatus.None));
        }

        if (friendship.Status == FriendshipStatus.Accepted)
        {
            return Results.Conflict(new ApiErrorResponse(
                "already_friends",
                "Cannot reject an already accepted friendship. Use unfriend instead.",
                DateTimeOffset.UtcNow));
        }

        if (friendship.RecipientId != currentUserId)
        {
            return Results.Json(
                new ApiErrorResponse(
                    "forbidden_friendship_action",
                    "Only the recipient of a friend request can reject it.",
                    DateTimeOffset.UtcNow),
                statusCode: StatusCodes.Status403Forbidden);
        }

        dbContext.Friendships.Remove(friendship);
        await dbContext.SaveChangesAsync(cancellationToken);

        return Results.Ok(new FriendshipStatusResponse(targetUserId, FriendshipStatus.None));
    }
    finally
    {
        pairLock.Release();
    }
}

static async Task<IResult> CancelFriendRequestAsync(
    Guid targetUserId,
    ClaimsPrincipal principal,
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
{
    if (!TryGetUserId(principal, out var currentUserId))
    {
        return Results.Unauthorized();
    }

    var pair = CanonicalizePair(currentUserId, targetUserId);
    var pairLock = FriendshipConcurrency.Locks.GetOrAdd(pair, _ => new SemaphoreSlim(1, 1));
    await pairLock.WaitAsync(cancellationToken);
    try
    {
        var friendship = await dbContext.Friendships
            .FirstOrDefaultAsync(f => f.LowUserId == pair.LowUserId && f.HighUserId == pair.HighUserId, cancellationToken);

        if (friendship is null)
        {
            return Results.Ok(new FriendshipStatusResponse(targetUserId, FriendshipStatus.None));
        }

        if (friendship.Status == FriendshipStatus.Accepted)
        {
            return Results.Conflict(new ApiErrorResponse(
                "already_friends",
                "Cannot cancel an already accepted friendship. Use unfriend instead.",
                DateTimeOffset.UtcNow));
        }

        if (friendship.RequesterId != currentUserId)
        {
            return Results.Json(
                new ApiErrorResponse(
                    "forbidden_friendship_action",
                    "Only the sender of a friend request can cancel it.",
                    DateTimeOffset.UtcNow),
                statusCode: StatusCodes.Status403Forbidden);
        }

        dbContext.Friendships.Remove(friendship);
        await dbContext.SaveChangesAsync(cancellationToken);

        return Results.Ok(new FriendshipStatusResponse(targetUserId, FriendshipStatus.None));
    }
    finally
    {
        pairLock.Release();
    }
}

static async Task<IResult> UnfriendAsync(
    Guid targetUserId,
    ClaimsPrincipal principal,
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
{
    if (!TryGetUserId(principal, out var currentUserId))
    {
        return Results.Unauthorized();
    }

    var pair = CanonicalizePair(currentUserId, targetUserId);
    var pairLock = FriendshipConcurrency.Locks.GetOrAdd(pair, _ => new SemaphoreSlim(1, 1));
    await pairLock.WaitAsync(cancellationToken);
    try
    {
        var friendship = await dbContext.Friendships
            .FirstOrDefaultAsync(f => f.LowUserId == pair.LowUserId && f.HighUserId == pair.HighUserId, cancellationToken);

        if (friendship is null)
        {
            return Results.Ok(new FriendshipStatusResponse(targetUserId, FriendshipStatus.None));
        }

        dbContext.Friendships.Remove(friendship);
        await dbContext.SaveChangesAsync(cancellationToken);

        return Results.Ok(new FriendshipStatusResponse(targetUserId, FriendshipStatus.None));
    }
    finally
    {
        pairLock.Release();
    }
}

static async Task<IResult> GetUserFriendIdsForServiceAsync(
    Guid userId,
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
{
    var friendships = await dbContext.Friendships
        .AsNoTracking()
        .Where(f => f.Status == FriendshipStatus.Accepted &&
                    (f.LowUserId == userId || f.HighUserId == userId))
        .ToListAsync(cancellationToken);

    var friendIds = friendships
        .Select(f => f.LowUserId == userId ? f.HighUserId : f.LowUserId)
        .Distinct()
        .ToList();

    return Results.Ok(friendIds);
}

static async Task SendFriendNotificationSafeAsync(
    IHttpClientFactory httpClientFactory,
    CreateFriendNotificationRequest request,
    CancellationToken cancellationToken)
{
    try
    {
        var client = httpClientFactory.CreateClient("SocialService");
        if (client.BaseAddress is null)
        {
            return;
        }

        await client.PostAsJsonAsync("/api/social/internal/notifications/friend", request, cancellationToken);
    }
    catch
    {
        // Best-effort notification delivery; never fail friendship state transitions if SocialService is unavailable.
    }
}

static class FriendshipConcurrency
{
    public static readonly ConcurrentDictionary<(Guid LowUserId, Guid HighUserId), SemaphoreSlim> Locks = new();
}

namespace IdentityService
{
    public sealed class IdentityServiceEntryPoint { }
}
