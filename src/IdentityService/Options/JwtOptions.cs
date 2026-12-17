namespace IdentityService.Options;

public sealed class JwtOptions
{
    public const string SectionName = "Jwt";

    public string? Issuer { get; set; }
    public string? Audience { get; set; }
    public string? SigningKey { get; set; }

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(Issuer)
        && !string.IsNullOrWhiteSpace(Audience)
        && !string.IsNullOrWhiteSpace(SigningKey)
        && SigningKey.Length >= 32;
}
