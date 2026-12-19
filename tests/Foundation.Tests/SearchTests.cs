using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using IdentityService;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SocialMedia.Contracts;
using SocialService;

namespace Foundation.Tests;

public sealed class SearchTests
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
        string displayName,
        string? bio = null)
    {
        var response = await identityClient.PostAsJsonAsync("/api/auth/register", new RegisterRequest(
            Username: username,
            Email: email,
            Password: "Password123!",
            DisplayName: displayName));

        response.EnsureSuccessStatusCode();
        var auth = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;

        if (!string.IsNullOrWhiteSpace(bio))
        {
            using var updateReq = new HttpRequestMessage(HttpMethod.Put, "/api/users/me")
            {
                Content = JsonContent.Create(new UpdateProfileRequest(DisplayName: displayName, Bio: bio))
            };
            updateReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", auth.AccessToken);
            var updateResp = await identityClient.SendAsync(updateReq);
            updateResp.EnsureSuccessStatusCode();
        }

        return auth;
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
    public async Task UserSearch_ReturnsAccurateRankedResults_ExcludesPrivateFields_AndDoesNotMatchEmail()
    {
        using var identityFactory = CreateIdentityFactory($"identity-search-acc-{Guid.NewGuid():N}");
        using var client = identityFactory.CreateClient();

        await RegisterUserAsync(client, "alice", "alice.secret@private-domain.example", "Alice Johnson", "Distributed systems");
        await RegisterUserAsync(client, "alice_dev", "alicedev@private-domain.example", "Alice Developer", "Dotnet engineer");
        await RegisterUserAsync(client, "charlie", "charlie.alice@private-domain.example", "Charlie Brown", "Frontend dev");
        await RegisterUserAsync(client, "dana", "dana@private-domain.example", "Dana Smith", "Reading Alice in Wonderland");

        // Search matching username, displayName, and bio (case-insensitive)
        var rawResponse = await client.GetAsync("/api/users/search?q=ALICE");
        Assert.Equal(HttpStatusCode.OK, rawResponse.StatusCode);

        var rawJson = await rawResponse.Content.ReadAsStringAsync();
        Assert.DoesNotContain("private-domain.example", rawJson, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("passwordHash", rawJson, StringComparison.OrdinalIgnoreCase);

        using (var doc = JsonDocument.Parse(rawJson))
        {
            var usersElement = doc.RootElement.GetProperty("users");
            foreach (var item in usersElement.EnumerateArray())
            {
                Assert.False(item.TryGetProperty("email", out _), "User search item must not expose email.");
                Assert.False(item.TryGetProperty("passwordHash", out _), "User search item must not expose passwordHash.");
            }
        }

        var result = JsonSerializer.Deserialize<UserSearchResponse>(
            rawJson,
            new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
        Assert.NotNull(result);
        Assert.Equal("ALICE", result.Query);
        Assert.Equal(3, result.TotalCount);
        Assert.Equal(3, result.Users.Count);
        Assert.False(result.HasMore);

        // Exact username match ranks first, then prefix match, then bio match; email-only match (charlie) is excluded
        Assert.Equal("alice", result.Users[0].Username);
        Assert.Equal("alice_dev", result.Users[1].Username);
        Assert.Equal("dana", result.Users[2].Username);
        Assert.DoesNotContain(result.Users, u => u.Username == "charlie");

        // Searching by email domain returns zero results
        var emailSearch = await client.GetFromJsonAsync<UserSearchResponse>("/api/users/search?q=private-domain.example");
        Assert.NotNull(emailSearch);
        Assert.Equal(0, emailSearch.TotalCount);
        Assert.Empty(emailSearch.Users);

        // Empty or whitespace query is bounded and returns empty results
        var emptySearch = await client.GetFromJsonAsync<UserSearchResponse>("/api/users/search?q=%20%20");
        Assert.NotNull(emptySearch);
        Assert.Equal(0, emptySearch.TotalCount);
        Assert.Empty(emptySearch.Users);
        Assert.False(emptySearch.HasMore);

        // Overly long query (> 100 chars) returns 400 BadRequest
        var tooLong = new string('a', 101);
        var tooLongResp = await client.GetAsync($"/api/users/search?q={tooLong}");
        Assert.Equal(HttpStatusCode.BadRequest, tooLongResp.StatusCode);
    }

    [Fact]
    public async Task UserSearch_PaginationAndBounds_ReturnDeterministicNonOverlappingPages()
    {
        using var identityFactory = CreateIdentityFactory($"identity-search-page-{Guid.NewGuid():N}");
        using var client = identityFactory.CreateClient();

        for (var i = 1; i <= 7; i++)
        {
            await RegisterUserAsync(client, $"devuser{i:D2}", $"devuser{i:D2}@example.com", $"Dev User {i:D2}");
        }

        var page1 = await client.GetFromJsonAsync<UserSearchResponse>("/api/users/search?q=devuser&page=1&pageSize=3");
        var page2 = await client.GetFromJsonAsync<UserSearchResponse>("/api/users/search?q=devuser&page=2&pageSize=3");
        var page3 = await client.GetFromJsonAsync<UserSearchResponse>("/api/users/search?q=devuser&page=3&pageSize=3");
        var page4 = await client.GetFromJsonAsync<UserSearchResponse>("/api/users/search?q=devuser&page=4&pageSize=3");

        Assert.NotNull(page1);
        Assert.NotNull(page2);
        Assert.NotNull(page3);
        Assert.NotNull(page4);

        Assert.Equal(7, page1.TotalCount);
        Assert.Equal(3, page1.Users.Count);
        Assert.True(page1.HasMore);

        Assert.Equal(7, page2.TotalCount);
        Assert.Equal(3, page2.Users.Count);
        Assert.True(page2.HasMore);

        Assert.Equal(7, page3.TotalCount);
        Assert.Single(page3.Users);
        Assert.False(page3.HasMore);

        Assert.Equal(7, page4.TotalCount);
        Assert.Empty(page4.Users);
        Assert.False(page4.HasMore);

        var allUserIds = page1.Users
            .Concat(page2.Users)
            .Concat(page3.Users)
            .Select(u => u.Id)
            .ToHashSet();
        Assert.Equal(7, allUserIds.Count);

        // Bounds clamping for page <= 0 and pageSize > 50
        var clamped = await client.GetFromJsonAsync<UserSearchResponse>("/api/users/search?q=devuser&page=0&pageSize=500");
        Assert.NotNull(clamped);
        Assert.Equal(1, clamped.Page);
        Assert.Equal(50, clamped.PageSize);
        Assert.Equal(7, clamped.Users.Count);
    }

    [Fact]
    public async Task PostSearch_FiltersPrivacyBeforePagination_AcrossOwnerFriendStrangerAnonymousAndUnfriend()
    {
        var identityDb = $"identity-postsearch-{Guid.NewGuid():N}";
        var socialDb = $"social-postsearch-{Guid.NewGuid():N}";

        using var identityFactory = CreateIdentityFactory(identityDb);
        using var identityClient = identityFactory.CreateClient();
        var owner = await RegisterUserAsync(identityClient, "owner_s", "owner_s@example.com", "Owner Search");
        var friend = await RegisterUserAsync(identityClient, "friend_s", "friend_s@example.com", "Friend Search");
        var stranger = await RegisterUserAsync(identityClient, "stranger_s", "stranger_s@example.com", "Stranger Search");

        await BecomeFriendsAsync(identityClient, owner, friend);

        using var socialFactory = CreateSocialFactory(socialDb, new ForwardingHandler(identityClient));
        using var socialClient = socialFactory.CreateClient();

        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", owner.AccessToken);

        async Task<PostResponse> CreatePostAsync(string content, PostAudience audience)
        {
            var resp = await socialClient.PostAsJsonAsync("/api/posts", new CreatePostRequest(content, audience));
            resp.EnsureSuccessStatusCode();
            await Task.Delay(12);
            return (await resp.Content.ReadFromJsonAsync<PostResponse>())!;
        }

        // Interleave audiences to verify privacy filtering happens strictly before pagination
        var public1 = await CreatePostAsync("Milestone public 1", PostAudience.Public);
        var onlyMe2 = await CreatePostAsync("Milestone onlyme 2", PostAudience.OnlyMe);
        var friends3 = await CreatePostAsync("Milestone friends 3", PostAudience.Friends);
        var public4 = await CreatePostAsync("Milestone public 4", PostAudience.Public);
        var onlyMe5 = await CreatePostAsync("Milestone onlyme 5", PostAudience.OnlyMe);
        var public6 = await CreatePostAsync("Milestone public 6", PostAudience.Public);
        await CreatePostAsync("Unrelated public message", PostAudience.Public);

        // Owner sees all 6 matching posts
        var ownerPage1 = await socialClient.GetFromJsonAsync<PostSearchResponse>("/api/posts/search?q=milestone&page=1&pageSize=2");
        Assert.NotNull(ownerPage1);
        Assert.Equal(6, ownerPage1.TotalCount);
        Assert.True(ownerPage1.HasMore);
        Assert.Equal(new[] { public6.Id, onlyMe5.Id }, ownerPage1.Posts.Select(p => p.Id).ToArray());

        // Friend sees Public + Friends (4 total), never OnlyMe
        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", friend.AccessToken);
        var friendPage1 = await socialClient.GetFromJsonAsync<PostSearchResponse>("/api/posts/search?q=milestone&page=1&pageSize=2");
        var friendPage2 = await socialClient.GetFromJsonAsync<PostSearchResponse>("/api/posts/search?q=milestone&page=2&pageSize=2");
        Assert.NotNull(friendPage1);
        Assert.NotNull(friendPage2);
        Assert.Equal(4, friendPage1.TotalCount);
        Assert.True(friendPage1.HasMore);
        Assert.Equal(new[] { public6.Id, public4.Id }, friendPage1.Posts.Select(p => p.Id).ToArray());
        Assert.Equal(4, friendPage2.TotalCount);
        Assert.False(friendPage2.HasMore);
        Assert.Equal(new[] { friends3.Id, public1.Id }, friendPage2.Posts.Select(p => p.Id).ToArray());

        var friendAllIds = friendPage1.Posts.Concat(friendPage2.Posts).Select(p => p.Id).ToHashSet();
        Assert.DoesNotContain(onlyMe2.Id, friendAllIds);
        Assert.DoesNotContain(onlyMe5.Id, friendAllIds);

        // Stranger sees ONLY Public (3 total), paginated cleanly without gaps
        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", stranger.AccessToken);
        var strangerPage1 = await socialClient.GetFromJsonAsync<PostSearchResponse>("/api/posts/search?q=milestone&page=1&pageSize=2");
        var strangerPage2 = await socialClient.GetFromJsonAsync<PostSearchResponse>("/api/posts/search?q=milestone&page=2&pageSize=2");
        Assert.NotNull(strangerPage1);
        Assert.NotNull(strangerPage2);
        Assert.Equal(3, strangerPage1.TotalCount);
        Assert.True(strangerPage1.HasMore);
        Assert.Equal(new[] { public6.Id, public4.Id }, strangerPage1.Posts.Select(p => p.Id).ToArray());
        Assert.Equal(3, strangerPage2.TotalCount);
        Assert.False(strangerPage2.HasMore);
        Assert.Equal(new[] { public1.Id }, strangerPage2.Posts.Select(p => p.Id).ToArray());

        // Anonymous sees ONLY Public (3 total)
        socialClient.DefaultRequestHeaders.Authorization = null;
        var anonResults = await socialClient.GetFromJsonAsync<PostSearchResponse>("/api/posts/search?q=milestone&page=1&pageSize=10");
        Assert.NotNull(anonResults);
        Assert.Equal(3, anonResults.TotalCount);
        Assert.False(anonResults.HasMore);
        Assert.All(anonResults.Posts, p => Assert.Equal(PostAudience.Public, p.Audience));

        // Unfriend revokes friend post visibility in search immediately
        identityClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", owner.AccessToken);
        var unfriendResp = await identityClient.DeleteAsync($"/api/friends/{friend.User.Id}");
        unfriendResp.EnsureSuccessStatusCode();

        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", friend.AccessToken);
        var afterUnfriend = await socialClient.GetFromJsonAsync<PostSearchResponse>("/api/posts/search?q=milestone&page=1&pageSize=10");
        Assert.NotNull(afterUnfriend);
        Assert.Equal(3, afterUnfriend.TotalCount);
        Assert.DoesNotContain(afterUnfriend.Posts, p => p.Id == friends3.Id);

        // Empty query returns bounded empty result; > 100 chars returns 400
        var emptyResp = await socialClient.GetFromJsonAsync<PostSearchResponse>("/api/posts/search?q=");
        Assert.NotNull(emptyResp);
        Assert.Equal(0, emptyResp.TotalCount);
        Assert.Empty(emptyResp.Posts);

        var longResp = await socialClient.GetAsync($"/api/posts/search?q={new string('x', 101)}");
        Assert.Equal(HttpStatusCode.BadRequest, longResp.StatusCode);
    }

    [Fact]
    public async Task PostSearch_IdentityServiceFailure_FailsClosedForFriendsPosts()
    {
        var identityDb = $"identity-search-fc-{Guid.NewGuid():N}";
        var socialDb = $"social-search-fc-{Guid.NewGuid():N}";

        using var identityFactory = CreateIdentityFactory(identityDb);
        using var identityClient = identityFactory.CreateClient();
        var owner = await RegisterUserAsync(identityClient, "owner_fc", "owner_fc@example.com", "Owner FC");
        var friend = await RegisterUserAsync(identityClient, "friend_fc", "friend_fc@example.com", "Friend FC");

        using var socialFactory = CreateSocialFactory(socialDb, new FailingHandler());
        using var socialClient = socialFactory.CreateClient();

        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", owner.AccessToken);
        var pub = await (await socialClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("Resilience public", PostAudience.Public)))
            .Content.ReadFromJsonAsync<PostResponse>();
        await socialClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("Resilience friends", PostAudience.Friends));

        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", friend.AccessToken);
        var res = await socialClient.GetFromJsonAsync<PostSearchResponse>("/api/posts/search?q=resilience");
        Assert.NotNull(res);
        Assert.Equal(1, res.TotalCount);
        Assert.Single(res.Posts);
        Assert.Equal(pub!.Id, res.Posts[0].Id);
    }

    [Fact]
    public async Task SearchEndpoints_HandleSqlAndWildcardInjectionPayloadsSafely()
    {
        var identityDb = $"identity-search-inj-{Guid.NewGuid():N}";
        var socialDb = $"social-search-inj-{Guid.NewGuid():N}";

        using var identityFactory = CreateIdentityFactory(identityDb);
        using var identityClient = identityFactory.CreateClient();
        var alice = await RegisterUserAsync(identityClient, "normaluser", "normal@example.com", "Normal User");

        using var socialFactory = CreateSocialFactory(socialDb, new ForwardingHandler(identityClient));
        using var socialClient = socialFactory.CreateClient();
        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", alice.AccessToken);

        await socialClient.PostAsJsonAsync("/api/posts", new CreatePostRequest("Ordinary searchable post", PostAudience.Public));
        var literalPercentPost = await (await socialClient.PostAsJsonAsync(
            "/api/posts",
            new CreatePostRequest("Discount 50% off_today", PostAudience.Public)))
            .Content.ReadFromJsonAsync<PostResponse>();

        string[] injectionPayloads =
        [
            "' OR '1'='1",
            "'; DROP TABLE identity.users; --",
            "\" OR 1=1 --",
            "%",
            "_"
        ];

        foreach (var payload in injectionPayloads)
        {
            var encoded = Uri.EscapeDataString(payload);

            var userResp = await identityClient.GetAsync($"/api/users/search?q={encoded}");
            Assert.Equal(HttpStatusCode.OK, userResp.StatusCode);
            var userResult = await userResp.Content.ReadFromJsonAsync<UserSearchResponse>();
            Assert.NotNull(userResult);
            Assert.Equal(0, userResult.TotalCount);

            var postResp = await socialClient.GetAsync($"/api/posts/search?q={encoded}");
            Assert.Equal(HttpStatusCode.OK, postResp.StatusCode);
            var postResult = await postResp.Content.ReadFromJsonAsync<PostSearchResponse>();
            Assert.NotNull(postResult);

            if (payload is "%" or "_")
            {
                // Matches only the post containing the literal character, never acts as a SQL LIKE wildcard
                Assert.Equal(1, postResult.TotalCount);
                Assert.Single(postResult.Posts);
                Assert.Equal(literalPercentPost!.Id, postResult.Posts[0].Id);
            }
            else
            {
                Assert.Equal(0, postResult.TotalCount);
            }
        }

        // Verify data remains intact after injection attempts
        var verifyUsers = await identityClient.GetFromJsonAsync<UserSearchResponse>("/api/users/search?q=normaluser");
        Assert.NotNull(verifyUsers);
        Assert.Equal(1, verifyUsers.TotalCount);

        var verifyPosts = await socialClient.GetFromJsonAsync<PostSearchResponse>("/api/posts/search?q=Ordinary");
        Assert.NotNull(verifyPosts);
        Assert.Equal(1, verifyPosts.TotalCount);
    }
}
