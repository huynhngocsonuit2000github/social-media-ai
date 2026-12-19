using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using IdentityService;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SocialMedia.Contracts;
using SocialService;

namespace Foundation.Tests;

public sealed class PostPrivacyTests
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

    private static WebApplicationFactory<SocialServiceEntryPoint> CreateSocialFactory(
        string dbName,
        HttpMessageHandler? identityHandler = null) =>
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
                    ["Jwt:SigningKey"] = TestSigningKey,
                    ["IdentityService:BaseUrl"] = identityHandler is not null ? "http://identity.test" : ""
                });
            });

            if (identityHandler is not null)
            {
                builder.ConfigureServices(services =>
                {
                    services.AddHttpClient("IdentityService", client =>
                    {
                        client.BaseAddress = new Uri("http://identity.test");
                    }).ConfigurePrimaryHttpMessageHandler(() => identityHandler);
                });
            }
        });

    private sealed class ForwardingHandler(HttpClient targetClient) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var forwarded = new HttpRequestMessage(request.Method, request.RequestUri?.PathAndQuery ?? "/");
            if (request.Headers.TryGetValues("Authorization", out var authValues))
            {
                forwarded.Headers.TryAddWithoutValidation("Authorization", authValues);
            }
            return targetClient.SendAsync(forwarded, cancellationToken);
        }
    }

    private sealed class FailingHandler : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            throw new HttpRequestException("Simulated IdentityService outage");
    }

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

    private static async Task BecomeFriendsAsync(HttpClient identityClient, AuthResponse requester, AuthResponse recipient)
    {
        identityClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", requester.AccessToken);
        var sendResponse = await identityClient.PostAsync($"/api/friends/requests/{recipient.User.Id}", null);
        sendResponse.EnsureSuccessStatusCode();

        identityClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", recipient.AccessToken);
        var acceptResponse = await identityClient.PostAsync($"/api/friends/requests/{requester.User.Id}/accept", null);
        acceptResponse.EnsureSuccessStatusCode();
        identityClient.DefaultRequestHeaders.Authorization = null;
    }

    [Fact]
    public async Task AudienceMatrix_EnforcesVisibility_OnFeedTimelineDirectAccessAndEngagement()
    {
        var identityDb = $"identity-privacy-{Guid.NewGuid():N}";
        var socialDb = $"social-privacy-{Guid.NewGuid():N}";

        using var identityFactory = CreateIdentityFactory(identityDb);
        using var identityClient = identityFactory.CreateClient();
        var owner = await RegisterUserAsync(identityClient, "owner", "owner@example.com", "Owner");
        var friend = await RegisterUserAsync(identityClient, "friend", "friend@example.com", "Friend");
        var stranger = await RegisterUserAsync(identityClient, "stranger", "stranger@example.com", "Stranger");

        await BecomeFriendsAsync(identityClient, owner, friend);

        using var socialFactory = CreateSocialFactory(socialDb, new ForwardingHandler(identityClient));
        using var socialClient = socialFactory.CreateClient();

        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", owner.AccessToken);
        var publicPost = await (await socialClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("Public post", PostAudience.Public)))
            .Content.ReadFromJsonAsync<PostResponse>();
        var friendsPost = await (await socialClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("Friends post", PostAudience.Friends)))
            .Content.ReadFromJsonAsync<PostResponse>();
        var onlyMePost = await (await socialClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("OnlyMe post", PostAudience.OnlyMe)))
            .Content.ReadFromJsonAsync<PostResponse>();

        // Owner sees all 3 posts
        var ownerFeed = await socialClient.GetFromJsonAsync<FeedResponse>("/api/posts");
        Assert.Equal(3, ownerFeed!.TotalCount);

        // Friend sees Public + Friends, not OnlyMe
        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", friend.AccessToken);
        var friendFeed = await socialClient.GetFromJsonAsync<FeedResponse>($"/api/posts?authorId={owner.User.Id}");
        Assert.Equal(2, friendFeed!.TotalCount);
        Assert.Contains(friendFeed.Posts, p => p.Id == publicPost!.Id);
        Assert.Contains(friendFeed.Posts, p => p.Id == friendsPost!.Id);
        Assert.DoesNotContain(friendFeed.Posts, p => p.Id == onlyMePost!.Id);

        Assert.Equal(HttpStatusCode.OK, (await socialClient.GetAsync($"/api/posts/{friendsPost!.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await socialClient.GetAsync($"/api/posts/{onlyMePost!.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await socialClient.PostAsJsonAsync($"/api/posts/{onlyMePost.Id}/comments", new CreateCommentRequest("Nope"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await socialClient.PostAsync($"/api/posts/{onlyMePost.Id}/like", null)).StatusCode);

        // Friend can engage with Friends post
        Assert.Equal(HttpStatusCode.Created, (await socialClient.PostAsJsonAsync($"/api/posts/{friendsPost.Id}/comments", new CreateCommentRequest("Nice!"))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await socialClient.PostAsync($"/api/posts/{friendsPost.Id}/like", null)).StatusCode);

        // Stranger sees only Public
        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", stranger.AccessToken);
        var strangerFeed = await socialClient.GetFromJsonAsync<FeedResponse>("/api/posts");
        Assert.Single(strangerFeed!.Posts);
        Assert.Equal(publicPost!.Id, strangerFeed.Posts[0].Id);

        Assert.Equal(HttpStatusCode.Forbidden, (await socialClient.GetAsync($"/api/posts/{friendsPost.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await socialClient.GetAsync($"/api/posts/{friendsPost.Id}/comments")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await socialClient.PostAsJsonAsync($"/api/posts/{friendsPost.Id}/comments", new CreateCommentRequest("Blocked"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await socialClient.PostAsync($"/api/posts/{friendsPost.Id}/like", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await socialClient.DeleteAsync($"/api/posts/{friendsPost.Id}/like")).StatusCode);
    }

    [Fact]
    public async Task Unfriend_And_AudienceEdit_RevokeAccessImmediately()
    {
        var identityDb = $"identity-unfriend-{Guid.NewGuid():N}";
        var socialDb = $"social-unfriend-{Guid.NewGuid():N}";

        using var identityFactory = CreateIdentityFactory(identityDb);
        using var identityClient = identityFactory.CreateClient();
        var owner = await RegisterUserAsync(identityClient, "owner2", "owner2@example.com", "Owner2");
        var friend = await RegisterUserAsync(identityClient, "friend2", "friend2@example.com", "Friend2");

        await BecomeFriendsAsync(identityClient, owner, friend);

        using var socialFactory = CreateSocialFactory(socialDb, new ForwardingHandler(identityClient));
        using var socialClient = socialFactory.CreateClient();

        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", owner.AccessToken);
        var post = await (await socialClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("Friends only", PostAudience.Friends)))
            .Content.ReadFromJsonAsync<PostResponse>();

        // Friend can see before unfriend
        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", friend.AccessToken);
        Assert.Equal(HttpStatusCode.OK, (await socialClient.GetAsync($"/api/posts/{post!.Id}")).StatusCode);

        // Unfriend
        identityClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", owner.AccessToken);
        var unfriendResponse = await identityClient.DeleteAsync($"/api/friends/{friend.User.Id}");
        unfriendResponse.EnsureSuccessStatusCode();

        // Former friend is now forbidden
        Assert.Equal(HttpStatusCode.Forbidden, (await socialClient.GetAsync($"/api/posts/{post.Id}")).StatusCode);

        // Owner edits audience to Public -> former friend can see it
        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", owner.AccessToken);
        var editResponse = await socialClient.PutAsJsonAsync($"/api/posts/{post.Id}", new UpdatePostRequest("Now public", PostAudience.Public));
        editResponse.EnsureSuccessStatusCode();
        var updated = await editResponse.Content.ReadFromJsonAsync<PostResponse>();
        Assert.Equal(PostAudience.Public, updated!.Audience);

        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", friend.AccessToken);
        Assert.Equal(HttpStatusCode.OK, (await socialClient.GetAsync($"/api/posts/{post.Id}")).StatusCode);
    }

    [Fact]
    public async Task IdentityServiceFailure_FailsClosedForFriendsPosts()
    {
        var identityDb = $"identity-failclosed-{Guid.NewGuid():N}";
        var socialDb = $"social-failclosed-{Guid.NewGuid():N}";

        using var identityFactory = CreateIdentityFactory(identityDb);
        using var identityClient = identityFactory.CreateClient();
        var owner = await RegisterUserAsync(identityClient, "owner3", "owner3@example.com", "Owner3");
        var friend = await RegisterUserAsync(identityClient, "friend3", "friend3@example.com", "Friend3");

        using var socialFactory = CreateSocialFactory(socialDb, new FailingHandler());
        using var socialClient = socialFactory.CreateClient();

        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", owner.AccessToken);
        var publicPost = await (await socialClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("Public", PostAudience.Public)))
            .Content.ReadFromJsonAsync<PostResponse>();
        var friendsPost = await (await socialClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("Friends", PostAudience.Friends)))
            .Content.ReadFromJsonAsync<PostResponse>();

        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", friend.AccessToken);
        var feed = await socialClient.GetFromJsonAsync<FeedResponse>("/api/posts");
        Assert.Single(feed!.Posts);
        Assert.Equal(publicPost!.Id, feed.Posts[0].Id);

        Assert.Equal(HttpStatusCode.Forbidden, (await socialClient.GetAsync($"/api/posts/{friendsPost!.Id}")).StatusCode);
    }
}
