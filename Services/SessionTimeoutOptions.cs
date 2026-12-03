namespace TelecomWebCore.Services;

/// <summary>
/// Idle (inactivity) session timeout. A signed-in user is logged out after
/// <see cref="IdleTimeoutMinutes"/> minutes with no activity. Configured by
/// <c>Session:IdleTimeoutMinutes</c> in appsettings (default 20).
/// </summary>
public sealed class SessionTimeoutOptions
{
    public const string SectionName = "Session";
    public const int DefaultIdleTimeoutMinutes = 20;

    public int IdleTimeoutMinutes { get; }

    public SessionTimeoutOptions(int idleTimeoutMinutes)
        => IdleTimeoutMinutes = idleTimeoutMinutes >= 1 ? idleTimeoutMinutes : DefaultIdleTimeoutMinutes;

    public static SessionTimeoutOptions From(IConfiguration configuration)
        => new(configuration.GetValue(SectionName + ":IdleTimeoutMinutes", DefaultIdleTimeoutMinutes));
}
