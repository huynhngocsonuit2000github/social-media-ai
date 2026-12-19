using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using IdentityService;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using SocialMedia.Contracts;
using SocialService;
using Xunit;

namespace Foundation.Tests;

public sealed class FriendshipTests : IClassFixture<WebApplicationFactory<IdentityServiceEntryPoint>>, IClassFixture<WebApplicationFactory<SocialServiceEntryPoint>>
{
    private readonly WebApplicationFactory<IdentityServiceEntryPoint> _identityFactory;
    private readonly WebApplicationFactory<SocialServiceEntryPoint> _socialFactory;

    public FriendshipTests(
        WebApplicationFactory<IdentityServiceEntryPoint> identityFactory,
        WebApplicationFactory<SocialServiceEntryPoint> socialFactory)
    {
        _identityFactory = identityFactory;
        _socialFactory = socialFactory;
    }

    private HttpClient CreateIdentityClient(string dbName) =>
        _identityFactory.WithWebHostBuilder(builder =>
        {
            builder.ConfigureAppConfiguration((_, config) =>
            {
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["Database:Provider"] = "InMemory",
                    ["Database:InMemoryName"] = dbName,
                    ["Jwt:Issuer"] = "social-media-identity",
                    ["Jwt:Audience"] = "social-media-clients",
                    ["Jwt:SigningKey"] = "dev-foundation-signing-key-minimum-32-chars-long"
                });
            });
        }).CreateClient();

    private HttpClient CreateSocialClient(string dbName) =>
        _socialFactory.WithWebHostBuilder(builder =>
        {
            builder.ConfigureAppConfiguration((_, config) =>
            {
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["Database:Provider"] = "InMemory",
                    ["Database:InMemoryName"] = dbName,
                    ["Jwt:Issuer"] = "social-media-identity",
                    ["Jwt:Audience"] = "social-media-clients",
                    ["Jwt:SigningKey"] = "dev-foundation-signing-key-minimum-32-chars-long"
                });
            });
        }).CreateClient();

    private static async Task<AuthResponse> RegisterUserAsync(HttpClient client, string username, string email, string displayName)
    {
        var response = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(
            username,
            email,
            "Password123!",
            displayName));
        response.EnsureSuccessStatusCode();
        var auth = await response.Content.ReadFromJsonAsync<AuthResponse>();
        Assert.NotNull(auth);
        return auth!;
    }

    [Fact]
    public async Task FriendshipLifecycle_MultiAccount_SymmetricAndAuthorized()
    {
        using var client = CreateIdentityClient($"friends-lifecycle-{Guid.NewGuid():N}");

        var alice = await RegisterUserAsync(client, "alice", "alice@example.com", "Alice");
        var bob = await RegisterUserAsync(client, "bob", "bob@example.com", "Bob");

        // Self-request is rejected
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", alice.AccessToken);
        var selfResp = await client.PostAsync($"/api/friends/requests/{alice.User.Id}", null);
        Assert.Equal(HttpStatusCode.BadRequest, selfResp.StatusCode);

        // Alice sends friend request to Bob
        var sendResp = await client.PostAsync($"/api/friends/requests/{bob.User.Id}", null);
        Assert.Equal(HttpStatusCode.OK, sendResp.StatusCode);
        var sendStatus = await sendResp.Content.ReadFromJsonAsync<FriendshipStatusResponse>();
        Assert.Equal(FriendshipStatus.PendingOutgoing, sendStatus?.Status);

        // Duplicate request by Alice is idempotent
        var dupResp = await client.PostAsync($"/api/friends/requests/{bob.User.Id}", null);
        Assert.Equal(HttpStatusCode.OK, dupResp.StatusCode);

        // Alice (sender) cannot accept or reject her own request
        var aliceAccept = await client.PostAsync($"/api/friends/requests/{bob.User.Id}/accept", null);
        Assert.Equal(HttpStatusCode.Forbidden, aliceAccept.StatusCode);
        var aliceReject = await client.PostAsync($"/api/friends/requests/{bob.User.Id}/reject", null);
        Assert.Equal(HttpStatusCode.Forbidden, aliceReject.StatusCode);

        // Bob (recipient) cannot cancel Alice's request
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", bob.AccessToken);
        var bobCancel = await client.PostAsync($"/api/friends/requests/{alice.User.Id}/cancel", null);
        Assert.Equal(HttpStatusCode.Forbidden, bobCancel.StatusCode);

        // Bob sees incoming request
        var bobPending = await client.GetFromJsonAsync<PendingFriendRequestsResponse>("/api/friends/requests");
        Assert.NotNull(bobPending);
        Assert.Single(bobPending!.Incoming);
        Assert.Equal(alice.User.Id, bobPending.Incoming[0].UserId);

        // Bob accepts
        var acceptResp = await client.PostAsync($"/api/friends/requests/{alice.User.Id}/accept", null);
        Assert.Equal(HttpStatusCode.OK, acceptResp.StatusCode);
        var acceptStatus = await acceptResp.Content.ReadFromJsonAsync<FriendshipStatusResponse>();
        Assert.Equal(FriendshipStatus.Accepted, acceptStatus?.Status);

        // Symmetric friends list for Bob and Alice
        var bobFriends = await client.GetFromJsonAsync<FriendListResponse>("/api/friends");
        Assert.NotNull(bobFriends);
        Assert.Single(bobFriends!.Friends);
        Assert.Equal(alice.User.Id, bobFriends.Friends[0].UserId);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", alice.AccessToken);
        var aliceFriends = await client.GetFromJsonAsync<FriendListResponse>("/api/friends");
        Assert.NotNull(aliceFriends);
        Assert.Single(aliceFriends!.Friends);
        Assert.Equal(bob.User.Id, aliceFriends.Friends[0].UserId);

        // Service API for Social returns friend IDs
        var serviceFriendIds = await client.GetFromJsonAsync<List<Guid>>($"/api/identity/users/{alice.User.Id}/friends");
        Assert.NotNull(serviceFriendIds);
        Assert.Contains(bob.User.Id, serviceFriendIds!);

        // Unfriend
        var unfriendResp = await client.DeleteAsync($"/api/friends/{bob.User.Id}");
        Assert.Equal(HttpStatusCode.OK, unfriendResp.StatusCode);
        var unfriendStatus = await unfriendResp.Content.ReadFromJsonAsync<FriendshipStatusResponse>();
        Assert.Equal(FriendshipStatus.None, unfriendStatus?.Status);

        var aliceFriendsAfter = await client.GetFromJsonAsync<FriendListResponse>("/api/friends");
        Assert.NotNull(aliceFriendsAfter);
        Assert.Empty(aliceFriendsAfter!.Friends);
    }

    [Fact]
    public async Task FriendNotifications_PersistedInSocialService()
    {
        var dbSuffix = Guid.NewGuid().ToString("N");
        using var identityClient = CreateIdentityClient($"friends-notif-id-{dbSuffix}");
        using var socialClient = CreateSocialClient($"friends-notif-soc-{dbSuffix}");

        var alice = await RegisterUserAsync(identityClient, "alice2", "alice2@example.com", "Alice Two");
        var bob = await RegisterUserAsync(identityClient, "bob2", "bob2@example.com", "Bob Two");

        var createNotifResp = await socialClient.PostAsJsonAsync(
            "/api/social/internal/notifications/friend",
            new CreateFriendNotificationRequest(
                bob.User.Id,
                alice.User.Id,
                alice.User.Username,
                alice.User.DisplayName,
                "friend_request",
                $"{alice.User.DisplayName} sent you a friend request."));
        Assert.Equal(HttpStatusCode.Created, createNotifResp.StatusCode);

        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", bob.AccessToken);
        var notifications = await socialClient.GetFromJsonAsync<NotificationListResponse>("/api/notifications");
        Assert.NotNull(notifications);
        Assert.Single(notifications!.Notifications);
        Assert.Equal("friend_request", notifications.Notifications[0].Type);
        Assert.Null(notifications.Notifications[0].PostId);
    }
}
