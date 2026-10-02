using GameServer.Services.Auth;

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
}
