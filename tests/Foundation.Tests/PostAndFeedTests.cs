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
}
