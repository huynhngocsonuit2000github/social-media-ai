using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using IdentityService;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using SocialMedia.Contracts;
using SocialService;

namespace Foundation.Tests;

public sealed class CommentAndNotificationTests
{
    private const string TestIssuer = "social-media-identity-test";
    private const string TestAudience = "social-media-clients-test";
    private const string TestSigningKey = "super-secret-signing-key-at-least-32-chars!";

    private static WebApplicationFactory<IdentityServiceEntryPoint> CreateIdentityFactory(string dbName) =>
        new WebApplicationFactory<IdentityServiceEntryPoint>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            builder.ConfigureAppConfiguration((_, config) =>
            {
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["Database:Provider"] = "InMemory",
                    ["Database:InMemoryName"] = dbName,
                    ["Jwt:Issuer"] = TestIssuer,
                    ["Jwt:Audience"] = TestAudience,
                    ["Jwt:SigningKey"] = TestSigningKey
                });
            });
        });

    private static WebApplicationFactory<SocialServiceEntryPoint> CreateSocialFactory(string dbName) =>
        new WebApplicationFactory<SocialServiceEntryPoint>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            builder.ConfigureAppConfiguration((_, config) =>
            {
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["Database:Provider"] = "InMemory",
                    ["Database:InMemoryName"] = dbName,
                    ["Jwt:Issuer"] = TestIssuer,
                    ["Jwt:Audience"] = TestAudience,
                    ["Jwt:SigningKey"] = TestSigningKey
                });
            });
        });

    private static async Task<AuthResponse> RegisterUserAsync(
        HttpClient identityClient,
        string username,
        string email,
        string displayName)
    {
        var response = await identityClient.PostAsJsonAsync("/api/auth/register", new RegisterRequest(
            Username: username,
            Email: email,
            Password: "Password123!",
            DisplayName: displayName));

        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
    }

    [Fact]
    public async Task Comments_Counts_Notifications_And_Persistence_WorkEndToEnd()
    {
        var identityDb = $"identity-comments-{Guid.NewGuid():N}";
        var socialDb = $"social-comments-{Guid.NewGuid():N}";

        using var identityFactory = CreateIdentityFactory(identityDb);
        using var identityClient = identityFactory.CreateClient();
        var alice = await RegisterUserAsync(identityClient, "alice", "alice@example.com", "Alice");
        var bob = await RegisterUserAsync(identityClient, "bob", "bob@example.com", "Bob");

        using var socialFactory = CreateSocialFactory(socialDb);
        using var anonClient = socialFactory.CreateClient();
        using var aliceClient = socialFactory.CreateClient();
        using var bobClient = socialFactory.CreateClient();

        aliceClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", alice.AccessToken);
        bobClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", bob.AccessToken);

        // Alice creates a post
        var createPostResponse = await aliceClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("Alice's post"));
        Assert.Equal(HttpStatusCode.Created, createPostResponse.StatusCode);
        var post = (await createPostResponse.Content.ReadFromJsonAsync<PostResponse>())!;
        Assert.Equal(0, post.CommentCount);

        // Bob comments on Alice's post -> creates a notification for Alice
        var bobCommentResponse = await bobClient.PostAsJsonAsync(
            $"/api/posts/{post.Id}/comments",
            new CreateCommentRequest("Nice post, Alice!"));
        Assert.Equal(HttpStatusCode.Created, bobCommentResponse.StatusCode);
        var bobComment = (await bobCommentResponse.Content.ReadFromJsonAsync<CommentResponse>())!;
        Assert.Equal(bob.User.Id, bobComment.AuthorId);
        Assert.Equal("bob", bobComment.AuthorUsername);
        Assert.Equal("Nice post, Alice!", bobComment.Content);

        // Alice comments on her own post -> should NOT create a self-notification
        var aliceCommentResponse = await aliceClient.PostAsJsonAsync(
            $"/api/posts/{post.Id}/comments",
            new CreateCommentRequest("Thanks Bob!"));
        Assert.Equal(HttpStatusCode.Created, aliceCommentResponse.StatusCode);

        // Comment count is accurate on both single post and feed
        var fetchedPost = await anonClient.GetFromJsonAsync<PostResponse>($"/api/posts/{post.Id}");
        Assert.NotNull(fetchedPost);
        Assert.Equal(2, fetchedPost.CommentCount);

        var feed = await anonClient.GetFromJsonAsync<FeedResponse>("/api/posts");
        Assert.NotNull(feed);
        Assert.Single(feed.Posts);
        Assert.Equal(2, feed.Posts[0].CommentCount);

        // Comments are listed in chronological order
        var commentList = await anonClient.GetFromJsonAsync<CommentListResponse>($"/api/posts/{post.Id}/comments");
        Assert.NotNull(commentList);
        Assert.Equal(2, commentList.TotalCount);
        Assert.Equal("Nice post, Alice!", commentList.Comments[0].Content);
        Assert.Equal("Thanks Bob!", commentList.Comments[1].Content);

        // Alice sees 1 unread notification; Bob sees 0
        var aliceNotifications = await aliceClient.GetFromJsonAsync<NotificationListResponse>("/api/notifications");
        Assert.NotNull(aliceNotifications);
        Assert.Equal(1, aliceNotifications.TotalCount);
        Assert.Equal(1, aliceNotifications.UnreadCount);
        Assert.Equal(bob.User.Id, aliceNotifications.Notifications[0].ActorUserId);
        Assert.False(aliceNotifications.Notifications[0].IsRead);

        var bobNotifications = await bobClient.GetFromJsonAsync<NotificationListResponse>("/api/notifications");
        Assert.NotNull(bobNotifications);
        Assert.Equal(0, bobNotifications.TotalCount);

        // Bob cannot mark Alice's notification as read
        var forbiddenRead = await bobClient.PostAsync(
            $"/api/notifications/{aliceNotifications.Notifications[0].Id}/read",
            null);
        Assert.Equal(HttpStatusCode.Forbidden, forbiddenRead.StatusCode);

        // Alice marks her notification as read
        var markReadResponse = await aliceClient.PostAsync(
            $"/api/notifications/{aliceNotifications.Notifications[0].Id}/read",
            null);
        Assert.Equal(HttpStatusCode.OK, markReadResponse.StatusCode);
        var readNotification = (await markReadResponse.Content.ReadFromJsonAsync<NotificationResponse>())!;
        Assert.True(readNotification.IsRead);

        // Verify persistence across a new factory instance
        using var restartedFactory = CreateSocialFactory(socialDb);
        using var restartedAliceClient = restartedFactory.CreateClient();
        restartedAliceClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", alice.AccessToken);

        var persistedComments = await restartedAliceClient.GetFromJsonAsync<CommentListResponse>($"/api/posts/{post.Id}/comments");
        Assert.NotNull(persistedComments);
        Assert.Equal(2, persistedComments.TotalCount);

        var persistedNotifications = await restartedAliceClient.GetFromJsonAsync<NotificationListResponse>("/api/notifications");
        Assert.NotNull(persistedNotifications);
        Assert.Equal(1, persistedNotifications.TotalCount);
        Assert.Equal(0, persistedNotifications.UnreadCount);
    }

    [Fact]
    public async Task CommentValidation_Authorization_And_CascadeDeletion_WorkCorrectly()
    {
        var identityDb = $"identity-comment-authz-{Guid.NewGuid():N}";
        var socialDb = $"social-comment-authz-{Guid.NewGuid():N}";

        using var identityFactory = CreateIdentityFactory(identityDb);
        using var identityClient = identityFactory.CreateClient();
        var alice = await RegisterUserAsync(identityClient, "alice", "alice@example.com", "Alice");
        var bob = await RegisterUserAsync(identityClient, "bob", "bob@example.com", "Bob");

        using var socialFactory = CreateSocialFactory(socialDb);
        using var anonClient = socialFactory.CreateClient();
        using var aliceClient = socialFactory.CreateClient();
        using var bobClient = socialFactory.CreateClient();

        aliceClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", alice.AccessToken);
        bobClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", bob.AccessToken);

        // Unauthenticated comment and notification access are rejected
        var anonComment = await anonClient.PostAsJsonAsync(
            $"/api/posts/{Guid.NewGuid()}/comments",
            new CreateCommentRequest("Hello"));
        Assert.Equal(HttpStatusCode.Unauthorized, anonComment.StatusCode);

        var anonNotifications = await anonClient.GetAsync("/api/notifications");
        Assert.Equal(HttpStatusCode.Unauthorized, anonNotifications.StatusCode);

        // Non-existent post returns 404
        var missingPostComment = await aliceClient.PostAsJsonAsync(
            $"/api/posts/{Guid.NewGuid()}/comments",
            new CreateCommentRequest("Hello"));
        Assert.Equal(HttpStatusCode.NotFound, missingPostComment.StatusCode);

        // Create a post and validate comment content
        var postResponse = await aliceClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("Post for cascade test"));
        var post = (await postResponse.Content.ReadFromJsonAsync<PostResponse>())!;

        var emptyComment = await bobClient.PostAsJsonAsync(
            $"/api/posts/{post.Id}/comments",
            new CreateCommentRequest("   "));
        Assert.Equal(HttpStatusCode.BadRequest, emptyComment.StatusCode);

        var tooLongComment = await bobClient.PostAsJsonAsync(
            $"/api/posts/{post.Id}/comments",
            new CreateCommentRequest(new string('a', 1001)));
        Assert.Equal(HttpStatusCode.BadRequest, tooLongComment.StatusCode);

        // Bob creates a valid comment -> creates notification for Alice
        var validComment = await bobClient.PostAsJsonAsync(
            $"/api/posts/{post.Id}/comments",
            new CreateCommentRequest("Will be cascade deleted"));
        Assert.Equal(HttpStatusCode.Created, validComment.StatusCode);

        // Alice deletes the post -> related comments and notifications are removed
        var deleteResponse = await aliceClient.DeleteAsync($"/api/posts/{post.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var commentsAfterDelete = await anonClient.GetAsync($"/api/posts/{post.Id}/comments");
        Assert.Equal(HttpStatusCode.NotFound, commentsAfterDelete.StatusCode);

        var notificationsAfterDelete = await aliceClient.GetFromJsonAsync<NotificationListResponse>("/api/notifications");
        Assert.NotNull(notificationsAfterDelete);
        Assert.Equal(0, notificationsAfterDelete.TotalCount);
    }
}
