using System.Net;
using System.Net.Http.Json;
using ApiGateway;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using SocialMedia.Contracts;
using Yarp.ReverseProxy.Forwarder;

namespace Foundation.Tests;

public sealed class GatewayRoutingTests : IAsyncLifetime
{
    private readonly IdentityServiceFactory _identityFactory = new();
    private readonly SocialServiceFactory _socialFactory = new();
    private WebApplicationFactory<ApiGatewayEntryPoint>? _gatewayFactory;

    public Task InitializeAsync()
    {
        var identityHandler = _identityFactory.Server.CreateHandler();
        var socialHandler = _socialFactory.Server.CreateHandler();

        _gatewayFactory = new WebApplicationFactory<ApiGatewayEntryPoint>()
            .WithWebHostBuilder(builder =>
            {
                builder.UseEnvironment("Testing");
                builder.ConfigureTestServices(services =>
                {
                    services.RemoveAll<IForwarderHttpClientFactory>();
                    services.AddSingleton<IForwarderHttpClientFactory>(
                        new InMemoryForwarderHttpClientFactory(identityHandler, socialHandler));

                    services.RemoveAll<IHttpClientFactory>();
                    services.AddSingleton<IHttpClientFactory>(
                        new InMemoryHttpClientFactory(identityHandler, socialHandler));
                });
            });

        return Task.CompletedTask;
    }

    public async Task DisposeAsync()
    {
        if (_gatewayFactory is not null)
        {
            await _gatewayFactory.DisposeAsync();
        }
        await _identityFactory.DisposeAsync();
        await _socialFactory.DisposeAsync();
    }

    [Fact]
    public async Task GatewayHealthAndAggregatedStatus_ReturnHealthy()
    {
        using var client = _gatewayFactory!.CreateClient();

        var healthResponse = await client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, healthResponse.StatusCode);

        var apiHealth = await client.GetFromJsonAsync<ServiceHealthResponse>("/api/health");
        Assert.NotNull(apiHealth);
        Assert.Equal("api-gateway", apiHealth.Service);
        Assert.Equal("Healthy", apiHealth.Status);

        var gatewayStatus = await client.GetFromJsonAsync<GatewayStatusResponse>("/api/gateway/status");
        Assert.NotNull(gatewayStatus);
        Assert.Equal("Healthy", gatewayStatus.Status);
        Assert.Equal(2, gatewayStatus.DownstreamServices.Count);
        Assert.All(gatewayStatus.DownstreamServices, service =>
        {
            Assert.True(service.Reachable);
            Assert.Equal("Healthy", service.Status);
        });
    }

    [Fact]
    public async Task GatewayRoutes_ForwardIdentityAndSocialRequestsToTargetServices()
    {
        using var client = _gatewayFactory!.CreateClient();

        var identityStatus = await client.GetFromJsonAsync<ServiceStatusResponse>("/api/identity/status");
        var socialStatus = await client.GetFromJsonAsync<ServiceStatusResponse>("/api/social/status");

        Assert.NotNull(identityStatus);
        Assert.Equal("identity-service", identityStatus.Service);
        Assert.True(identityStatus.Database.Connected);

        Assert.NotNull(socialStatus);
        Assert.Equal("social-service", socialStatus.Service);
        Assert.True(socialStatus.Database.Connected);
    }

    [Fact]
    public async Task GatewayRoutes_ForwardUserAndPostSearchRequestsToTargetServices()
    {
        using var client = _gatewayFactory!.CreateClient();

        var userSearch = await client.GetFromJsonAsync<UserSearchResponse>("/api/users/search?q=test");
        var postSearch = await client.GetFromJsonAsync<PostSearchResponse>("/api/posts/search?q=test");

        Assert.NotNull(userSearch);
        Assert.Equal("test", userSearch.Query);
        Assert.Equal(1, userSearch.Page);

        Assert.NotNull(postSearch);
        Assert.Equal("test", postSearch.Query);
        Assert.Equal(1, postSearch.Page);
    }

    [Fact]
    public async Task GatewayRoutes_ForwardNotificationsToSocialService()
    {
        using var client = _gatewayFactory!.CreateClient();

        // Must route through ApiGateway to SocialService (401 Unauthorized, NOT 404 Not Found)
        var unauthList = await client.GetAsync("/api/notifications");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthList.StatusCode);

        var unauthRead = await client.PostAsJsonAsync($"/api/notifications/{Guid.NewGuid()}/read", new { });
        Assert.Equal(HttpStatusCode.Unauthorized, unauthRead.StatusCode);
    }

    private sealed class InMemoryForwarderHttpClientFactory(
        HttpMessageHandler identityHandler,
        HttpMessageHandler socialHandler) : IForwarderHttpClientFactory
    {
        public HttpMessageInvoker CreateClient(ForwarderHttpClientContext context)
        {
            var handler = string.Equals(context.ClusterId, "identity-cluster", StringComparison.OrdinalIgnoreCase)
                ? identityHandler
                : socialHandler;

            return new HttpMessageInvoker(handler, disposeHandler: false);
        }
    }

    private sealed class InMemoryHttpClientFactory(
        HttpMessageHandler identityHandler,
        HttpMessageHandler socialHandler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name)
        {
            var handler = string.Equals(name, "identity-cluster", StringComparison.OrdinalIgnoreCase)
                ? identityHandler
                : socialHandler;

            return new HttpClient(handler, disposeHandler: false);
        }
    }
}
