using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using IdentityService;
using IdentityService.Data;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SocialMedia.Contracts;
using SocialService;

namespace Foundation.Tests;

public sealed class AccountAndProfileTests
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

    [Fact]
    public async Task Register_Login_Logout_And_DuplicateAccount_WorkAsExpected()
    {
        using var factory = CreateIdentityFactory($"identity-auth-{Guid.NewGuid():N}");
        using var client = factory.CreateClient();

        var registerResponse = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(
            Username: "alice",
            Email: "alice@example.com",
            Password: "Password123!",
            DisplayName: "Alice",
            AvatarUrl: "https://example.com/alice.png"));

        Assert.Equal(HttpStatusCode.Created, registerResponse.StatusCode);
        var auth = await registerResponse.Content.ReadFromJsonAsync<AuthResponse>();
        Assert.NotNull(auth);
        Assert.False(string.IsNullOrWhiteSpace(auth.AccessToken));
        Assert.Equal("alice", auth.User.Username);

        // Verify password is stored hashed, never plaintext
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<IdentityDbContext>();
            var storedUser = db.Users.Single(u => u.Id == auth.User.Id);
            Assert.NotEqual("Password123!", storedUser.PasswordHash);
            Assert.Contains('.', storedUser.PasswordHash);
        }

        // Duplicate username/email returns 409 Conflict
        var duplicateResponse = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(
            Username: "alice",
            Email: "alice@example.com",
            Password: "Password123!"));
        Assert.Equal(HttpStatusCode.Conflict, duplicateResponse.StatusCode);

        // Invalid password returns 401 Unauthorized
        var badLoginResponse = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest(
            Identifier: "alice@example.com",
            Password: "WrongPassword!"));
        Assert.Equal(HttpStatusCode.Unauthorized, badLoginResponse.StatusCode);

        // Valid login returns 200 OK with JWT
        var loginResponse = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest(
            Identifier: "alice@example.com",
            Password: "Password123!"));
        Assert.Equal(HttpStatusCode.OK, loginResponse.StatusCode);
        var loginAuth = await loginResponse.Content.ReadFromJsonAsync<AuthResponse>();
        Assert.NotNull(loginAuth);

        // Logout requires valid token
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", loginAuth.AccessToken);
        var logoutResponse = await client.PostAsync("/api/auth/logout", content: null);
        Assert.Equal(HttpStatusCode.OK, logoutResponse.StatusCode);
    }

    [Fact]
    public async Task ProfileUpdate_EnforcesOwnership_And_RejectsInvalidTokens()
    {
        using var factory = CreateIdentityFactory($"identity-profile-{Guid.NewGuid():N}");
        using var client = factory.CreateClient();

        // Invalid token is rejected
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "not-a-valid-jwt");
        var invalidTokenResponse = await client.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.Unauthorized, invalidTokenResponse.StatusCode);
        client.DefaultRequestHeaders.Authorization = null;

        // Register two users
        var user1Resp = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest("user1", "user1@example.com", "Password123!"));
        var user1 = await user1Resp.Content.ReadFromJsonAsync<AuthResponse>();
        Assert.NotNull(user1);

        var user2Resp = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest("user2", "user2@example.com", "Password123!"));
        var user2 = await user2Resp.Content.ReadFromJsonAsync<AuthResponse>();
        Assert.NotNull(user2);

        // User 1 updates own profile
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", user1.AccessToken);
        var updateOwnResp = await client.PutAsJsonAsync("/api/users/me", new UpdateProfileRequest(
            DisplayName: "User One Updated",
            AvatarUrl: "https://example.com/u1.png",
            CoverUrl: "https://example.com/u1-cover.png",
            Bio: "Building distributed social apps."));
        Assert.Equal(HttpStatusCode.OK, updateOwnResp.StatusCode);
        var updatedProfile = await updateOwnResp.Content.ReadFromJsonAsync<UserProfileResponse>();
        Assert.NotNull(updatedProfile);
        Assert.Equal("User One Updated", updatedProfile.DisplayName);
        Assert.Equal("https://example.com/u1.png", updatedProfile.AvatarUrl);
        Assert.Equal("https://example.com/u1-cover.png", updatedProfile.CoverUrl);
        Assert.Equal("Building distributed social apps.", updatedProfile.Bio);

        // Public/authenticated lookup returns persisted profile fields
        var getProfileResp = await client.GetAsync($"/api/users/{user1.User.Id}");
        Assert.Equal(HttpStatusCode.OK, getProfileResp.StatusCode);
        var fetchedProfile = await getProfileResp.Content.ReadFromJsonAsync<UserProfileResponse>();
        Assert.NotNull(fetchedProfile);
        Assert.Equal("https://example.com/u1-cover.png", fetchedProfile.CoverUrl);
        Assert.Equal("Building distributed social apps.", fetchedProfile.Bio);

        // User 1 cannot edit User 2's profile
        var updateOtherResp = await client.PutAsJsonAsync($"/api/users/{user2.User.Id}", new UpdateProfileRequest(
            DisplayName: "Hacked",
            CoverUrl: "https://example.com/hacked.png",
            Bio: "Hacked bio"));
        Assert.Equal(HttpStatusCode.Forbidden, updateOtherResp.StatusCode);
    }

    [Fact]
    public async Task SocialService_Validates_IdentityService_Jwt()
    {
        using var identityFactory = CreateIdentityFactory($"identity-prop-{Guid.NewGuid():N}");
        using var socialFactory = CreateSocialFactory($"social-prop-{Guid.NewGuid():N}");
        using var identityClient = identityFactory.CreateClient();
        using var socialClient = socialFactory.CreateClient();

        // Unauthenticated request to protected SocialService endpoint fails
        var unauthResp = await socialClient.GetAsync("/api/social/me");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthResp.StatusCode);

        // Register on IdentityService and propagate JWT to SocialService
        var regResp = await identityClient.PostAsJsonAsync("/api/auth/register", new RegisterRequest(
            Username: "bob",
            Email: "bob@example.com",
            Password: "Password123!",
            DisplayName: "Bob"));
        var auth = await regResp.Content.ReadFromJsonAsync<AuthResponse>();
        Assert.NotNull(auth);

        socialClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.AccessToken);
        var meResp = await socialClient.GetAsync("/api/social/me");
        Assert.Equal(HttpStatusCode.OK, meResp.StatusCode);
        var descriptor = await meResp.Content.ReadFromJsonAsync<UserIdentityDescriptor>();
        Assert.NotNull(descriptor);
        Assert.Equal(auth.User.Id, descriptor.UserId);
        Assert.Equal("bob", descriptor.Username);
    }
}
