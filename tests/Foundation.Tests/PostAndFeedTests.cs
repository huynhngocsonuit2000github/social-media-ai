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

public sealed class PostAndFeedTests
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
    public async Task PostCrud_LatestFirstFeed_And_Persistence_WorkEndToEnd()
    {
        var identityDb = $"identity-posts-{Guid.NewGuid():N}";
        var socialDb = $"social-posts-{Guid.NewGuid():N}";

        using var identityFactory = CreateIdentityFactory(identityDb);
        using var identityClient = identityFactory.CreateClient();
        var alice = await RegisterUserAsync(identityClient, "alice", "alice@example.com", "Alice");

        using var socialFactory = CreateSocialFactory(socialDb);
        using var socialClient = socialFactory.CreateClient();
        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", alice.AccessToken);

        // Create two posts
        var firstResponse = await socialClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("First post"));
        Assert.Equal(HttpStatusCode.Created, firstResponse.StatusCode);
        var firstPost = await firstResponse.Content.ReadFromJsonAsync<PostResponse>();
        Assert.NotNull(firstPost);
        Assert.Equal(alice.User.Id, firstPost.AuthorId);
        Assert.Equal("alice", firstPost.AuthorUsername);
        Assert.False(firstPost.IsEdited);

        await Task.Delay(15);

        var secondResponse = await socialClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("Second post"));
        Assert.Equal(HttpStatusCode.Created, secondResponse.StatusCode);
        var secondPost = await secondResponse.Content.ReadFromJsonAsync<PostResponse>();
        Assert.NotNull(secondPost);

        // Verify latest-first feed ordering
        var feed = await socialClient.GetFromJsonAsync<FeedResponse>("/api/posts");
        Assert.NotNull(feed);
        Assert.Equal(2, feed.TotalCount);
        Assert.Equal(2, feed.Posts.Count);
        Assert.Equal(secondPost.Id, feed.Posts[0].Id);
        Assert.Equal(firstPost.Id, feed.Posts[1].Id);

        // Verify authorId timeline filtering
        var authorFeed = await socialClient.GetFromJsonAsync<FeedResponse>($"/api/posts?authorId={alice.User.Id}");
        Assert.NotNull(authorFeed);
        Assert.Equal(2, authorFeed.TotalCount);
        Assert.All(authorFeed.Posts, p => Assert.Equal(alice.User.Id, p.AuthorId));

        var otherAuthorFeed = await socialClient.GetFromJsonAsync<FeedResponse>($"/api/posts?authorId={Guid.NewGuid()}");
        Assert.NotNull(otherAuthorFeed);
        Assert.Equal(0, otherAuthorFeed.TotalCount);
        Assert.Empty(otherAuthorFeed.Posts);

        // Edit own post
        var updateResponse = await socialClient.PutAsJsonAsync($"/api/posts/{firstPost.Id}", new UpdatePostRequest("First post (edited)"));
        Assert.Equal(HttpStatusCode.OK, updateResponse.StatusCode);
        var updatedPost = await updateResponse.Content.ReadFromJsonAsync<PostResponse>();
        Assert.NotNull(updatedPost);
        Assert.Equal("First post (edited)", updatedPost.Content);
        Assert.True(updatedPost.IsEdited);

        // Delete own post
        var deleteResponse = await socialClient.DeleteAsync($"/api/posts/{secondPost.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var deletedLookup = await socialClient.GetAsync($"/api/posts/{secondPost.Id}");
        Assert.Equal(HttpStatusCode.NotFound, deletedLookup.StatusCode);

        // Verify persistence across a new factory instance backed by the same database
        using var restartedFactory = CreateSocialFactory(socialDb);
        using var restartedClient = restartedFactory.CreateClient();
        var persistedFeed = await restartedClient.GetFromJsonAsync<FeedResponse>("/api/posts");
        Assert.NotNull(persistedFeed);
        Assert.Single(persistedFeed.Posts);
        Assert.Equal(firstPost.Id, persistedFeed.Posts[0].Id);
        Assert.Equal("First post (edited)", persistedFeed.Posts[0].Content);
    }

    [Fact]
    public async Task PostAuthorization_And_Validation_EnforceOwnershipAndRules()
    {
        var identityDb = $"identity-authz-{Guid.NewGuid():N}";
        var socialDb = $"social-authz-{Guid.NewGuid():N}";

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

        // Unauthenticated write is rejected
        var unauthCreate = await anonClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("Anon post"));
        Assert.Equal(HttpStatusCode.Unauthorized, unauthCreate.StatusCode);

        // Validation: empty or > 2000 chars rejected
        var emptyCreate = await aliceClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("   "));
        Assert.Equal(HttpStatusCode.BadRequest, emptyCreate.StatusCode);

        var tooLongCreate = await aliceClient.PostAsJsonAsync("/api/posts", new CreatePostRequest(new string('a', 2001)));
        Assert.Equal(HttpStatusCode.BadRequest, tooLongCreate.StatusCode);

        // Alice creates a post
        var createResponse = await aliceClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("Alice's post"));
        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);
        var alicePost = await createResponse.Content.ReadFromJsonAsync<PostResponse>();
        Assert.NotNull(alicePost);

        // Bob cannot edit or delete Alice's post
        var bobEdit = await bobClient.PutAsJsonAsync($"/api/posts/{alicePost.Id}", new UpdatePostRequest("Hacked"));
        Assert.Equal(HttpStatusCode.Forbidden, bobEdit.StatusCode);

        var bobDelete = await bobClient.DeleteAsync($"/api/posts/{alicePost.Id}");
        Assert.Equal(HttpStatusCode.Forbidden, bobDelete.StatusCode);
    }

    [Fact]
    public async Task PostLikes_AreUnique_ConcurrentSafe_Authorized_And_Persistent()
    {
        var identityDb = $"identity-likes-{Guid.NewGuid():N}";
        var socialDb = $"social-likes-{Guid.NewGuid():N}";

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

        var createResponse = await aliceClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("Likeable post"));
        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);
        var post = await createResponse.Content.ReadFromJsonAsync<PostResponse>();
        Assert.NotNull(post);

        // Unauthorized user cannot like or unlike
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.PostAsync($"/api/posts/{post.Id}/like", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.DeleteAsync($"/api/posts/{post.Id}/like")).StatusCode);

        // Concurrent like requests from Alice produce exactly 1 like
        var concurrentLikes = await Task.WhenAll(
            Enumerable.Range(0, 5).Select(_ => aliceClient.PostAsync($"/api/posts/{post.Id}/like", null)));
        foreach (var resp in concurrentLikes)
        {
            Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
            var likePayload = await resp.Content.ReadFromJsonAsync<PostLikeResponse>();
            Assert.NotNull(likePayload);
            Assert.Equal(1, likePayload.LikeCount);
            Assert.True(likePayload.IsLikedByCurrentUser);
        }

        // Bob likes the same post -> count becomes 2
        var bobLikeResp = await bobClient.PostAsync($"/api/posts/{post.Id}/like", null);
        Assert.Equal(HttpStatusCode.OK, bobLikeResp.StatusCode);
        var bobLike = await bobLikeResp.Content.ReadFromJsonAsync<PostLikeResponse>();
        Assert.NotNull(bobLike);
        Assert.Equal(2, bobLike.LikeCount);
        Assert.True(bobLike.IsLikedByCurrentUser);

        // Alice unlikes -> count becomes 1, Alice sees IsLikedByCurrentUser=false, Bob sees true
        var aliceUnlikeResp = await aliceClient.DeleteAsync($"/api/posts/{post.Id}/like");
        Assert.Equal(HttpStatusCode.OK, aliceUnlikeResp.StatusCode);
        var aliceUnlike = await aliceUnlikeResp.Content.ReadFromJsonAsync<PostLikeResponse>();
        Assert.NotNull(aliceUnlike);
        Assert.Equal(1, aliceUnlike.LikeCount);
        Assert.False(aliceUnlike.IsLikedByCurrentUser);

        // Persistence across restart
        using var restartedFactory = CreateSocialFactory(socialDb);
        using var restartedBobClient = restartedFactory.CreateClient();
        restartedBobClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", bob.AccessToken);
        var persistedPost = await restartedBobClient.GetFromJsonAsync<PostResponse>($"/api/posts/{post.Id}");
        Assert.NotNull(persistedPost);
        Assert.Equal(1, persistedPost.LikeCount);
        Assert.True(persistedPost.IsLikedByCurrentUser);

        // Deleted post cannot be liked
        var deleteResp = await aliceClient.DeleteAsync($"/api/posts/{post.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResp.StatusCode);
        var likeDeletedResp = await bobClient.PostAsync($"/api/posts/{post.Id}/like", null);
        Assert.Equal(HttpStatusCode.NotFound, likeDeletedResp.StatusCode);
    }

    [Fact]
    public async Task CursorPagination_ReturnsStableNonOverlappingPages_AndRejectsInvalidCursor()
    {
        var identityDb = $"identity-cursor-{Guid.NewGuid():N}";
        var socialDb = $"social-cursor-{Guid.NewGuid():N}";

        using var identityFactory = CreateIdentityFactory(identityDb);
        using var identityClient = identityFactory.CreateClient();
        var alice = await RegisterUserAsync(identityClient, "alice", "alice@example.com", "Alice");

        using var socialFactory = CreateSocialFactory(socialDb);
        using var socialClient = socialFactory.CreateClient();
        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", alice.AccessToken);

        var createdIds = new List<Guid>();
        for (var i = 1; i <= 5; i++)
        {
            var resp = await socialClient.PostAsJsonAsync("/api/posts", new CreatePostRequest($"Post {i}"));
            Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
            var created = await resp.Content.ReadFromJsonAsync<PostResponse>();
            Assert.NotNull(created);
            createdIds.Add(created.Id);
            await Task.Delay(5);
        }

        var page1 = await socialClient.GetFromJsonAsync<FeedResponse>("/api/posts?limit=2");
        Assert.NotNull(page1);
        Assert.Equal(5, page1.TotalCount);
        Assert.Equal(2, page1.Posts.Count);
        Assert.True(page1.HasMore);
        Assert.False(string.IsNullOrWhiteSpace(page1.NextCursor));

        var page2 = await socialClient.GetFromJsonAsync<FeedResponse>($"/api/posts?limit=2&cursor={Uri.EscapeDataString(page1.NextCursor!)}");
        Assert.NotNull(page2);
        Assert.Equal(5, page2.TotalCount);
        Assert.Equal(2, page2.Posts.Count);
        Assert.True(page2.HasMore);
        Assert.False(string.IsNullOrWhiteSpace(page2.NextCursor));

        var page3 = await socialClient.GetFromJsonAsync<FeedResponse>($"/api/posts?limit=2&cursor={Uri.EscapeDataString(page2.NextCursor!)}");
        Assert.NotNull(page3);
        Assert.Equal(5, page3.TotalCount);
        Assert.Single(page3.Posts);
        Assert.False(page3.HasMore);
        Assert.Null(page3.NextCursor);

        var allPagedIds = page1.Posts.Concat(page2.Posts).Concat(page3.Posts).Select(p => p.Id).ToList();
        Assert.Equal(5, allPagedIds.Distinct().Count());
        Assert.Equal(createdIds.AsEnumerable().Reverse().ToList(), allPagedIds);

        var invalidResp = await socialClient.GetAsync("/api/posts?cursor=not-a-valid-cursor");
        Assert.Equal(HttpStatusCode.BadRequest, invalidResp.StatusCode);
    }
}
