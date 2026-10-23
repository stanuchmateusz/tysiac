using GameServer.Services.Auth;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;

namespace GameServer.Test;

public class WebAuthnFactoryTests
{
    [Fact]
    public void ResolveRpId_UsesRequestHostWhenConfiguredValueIsAnotherSite()
    {
        Assert.Equal("tysiac.crabdance.com", WebAuthnFactory.ResolveRpId("localhost", "tysiac.crabdance.com"));
    }

    [Fact]
    public void ResolveRpId_KeepsConfiguredParentDomain()
    {
        Assert.Equal("crabdance.com", WebAuthnFactory.ResolveRpId("crabdance.com", "tysiac.crabdance.com"));
        Assert.Equal("localhost", WebAuthnFactory.ResolveRpId("localhost", "localhost"));
    }

    [Fact]
    public void ResolveRpId_UsesHostWhenUnset()
    {
        Assert.Equal("tysiac.crabdance.com", WebAuthnFactory.ResolveRpId(null, "tysiac.crabdance.com"));
        Assert.Equal("localhost", WebAuthnFactory.ResolveRpId("  ", null));
    }

    [Fact]
    public void ResolveRpId_PreservesConfiguredPublicDomainWhenBehindReverseProxy()
    {
        Assert.Equal("tysiac.crabdance.com", WebAuthnFactory.ResolveRpId("tysiac.crabdance.com", "localhost"));
        Assert.Equal("tysiac.crabdance.com", WebAuthnFactory.ResolveRpId("tysiac.crabdance.com", "127.0.0.1"));
        Assert.Equal("tysiac.crabdance.com", WebAuthnFactory.ResolveRpId("tysiac.crabdance.com", "backend"));
    }

    [Fact]
    public void GetEffectiveHost_ExtractsFromXForwardedHost()
    {
        var context = new DefaultHttpContext();
        context.Request.Headers["X-Forwarded-Host"] = "tysiac.crabdance.com:443, proxy1";
        context.Request.Host = new HostString("backend:5000");

        var host = WebAuthnFactory.GetEffectiveHost(context.Request);
        Assert.Equal("tysiac.crabdance.com", host);
    }

    [Fact]
    public void Current_IncludesOriginsFromConfigRefererAndForwardedHost()
    {
        var context = new DefaultHttpContext();
        context.Request.Headers.Origin = "https://tysiac.crabdance.com";
        context.Request.Headers.Referer = "https://tysiac.crabdance.com/profile";
        context.Request.Headers["X-Forwarded-Host"] = "tysiac.crabdance.com";

        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["WEBAUTHN_RP_ID"] = "tysiac.crabdance.com",
                ["WEBAUTHN_RP_NAME"] = "Tysiac",
                ["WEBAUTHN_ORIGINS"] = "https://tysiac.crabdance.com/"
            })
            .Build();

        var accessor = new HttpContextAccessor { HttpContext = context };
        var factory = new WebAuthnFactory(accessor, config);
        var ctx = factory.Current();

        Assert.Equal("tysiac.crabdance.com", ctx.RpId);
        Assert.Equal("Tysiac", ctx.RpName);
        Assert.Contains("https://tysiac.crabdance.com", ctx.Origins);
    }
}
