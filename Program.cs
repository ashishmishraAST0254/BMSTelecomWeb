using Microsoft.AspNetCore.Authentication.Cookies;
using TelecomWebCore.Services.DataService;

var builder = WebApplication.CreateBuilder(args);

// MVC
builder.Services.AddControllersWithViews();

// Allow the antiforgery token to be supplied via a request header (used by the Master
// admin screens that POST JSON via fetch). Views emit the token with @Html.AntiForgeryToken().
builder.Services.AddAntiforgery(options => options.HeaderName = "RequestVerificationToken");

// ---- TelecomDataService client (options + named HttpClient via IHttpClientFactory) ----
builder.Services.Configure<DataServiceOptions>(
    builder.Configuration.GetSection(DataServiceOptions.SectionName));

builder.Services.AddHttpClient(DataServiceClient.HttpClientName, (sp, client) =>
{
    var opts = builder.Configuration.GetSection(DataServiceOptions.SectionName).Get<DataServiceOptions>()
               ?? new DataServiceOptions();
    var baseUrl = (opts.BaseUrl ?? "http://localhost:5220/").TrimEnd('/') + "/";
    client.BaseAddress = new Uri(baseUrl);
    // DataService:TimeoutSeconds (default 120). Was a fixed 30 s, too short for heavy reports.
    client.Timeout = TimeSpan.FromSeconds(opts.TimeoutSeconds > 0 ? opts.TimeoutSeconds : 120);
});

builder.Services.AddScoped<IDataServiceClient, DataServiceClient>();

// ---- SEPARATE microservice client (appliedenergyapi via ApiGateway) ----
// Additive: this runs alongside the TelecomDataService client above and does not change it.
builder.Services.Configure<TelecomWebCore.Services.Microservice.MicroserviceOptions>(
    builder.Configuration.GetSection(TelecomWebCore.Services.Microservice.MicroserviceOptions.SectionName));

builder.Services.AddHttpClient(TelecomWebCore.Services.Microservice.MicroserviceClient.HttpClientName, (sp, client) =>
{
    var opts = builder.Configuration
        .GetSection(TelecomWebCore.Services.Microservice.MicroserviceOptions.SectionName)
        .Get<TelecomWebCore.Services.Microservice.MicroserviceOptions>()
        ?? new TelecomWebCore.Services.Microservice.MicroserviceOptions();
    var baseUrl = (opts.BaseUrl ?? "http://localhost:5140/").TrimEnd('/') + "/";
    client.BaseAddress = new Uri(baseUrl);
    // Microservice:TimeoutSeconds (default 120). Was a fixed 30 s.
    client.Timeout = TimeSpan.FromSeconds(opts.TimeoutSeconds > 0 ? opts.TimeoutSeconds : 120);
});

builder.Services.AddScoped<TelecomWebCore.Services.Microservice.IMicroserviceClient,
    TelecomWebCore.Services.Microservice.MicroserviceClient>();

// Needed by MsTokenAccessor to read the current user's token claims + re-sign the cookie.
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<TelecomWebCore.Services.Microservice.MsTokenAccessor>();

// Idle session timeout (default 20 minutes with no activity; Session:IdleTimeoutMinutes).
// The cookie rules (expiry, renew-on-every-request, 401 for AJAX) live in AuthCookieSetup.
var sessionTimeout = TelecomWebCore.Services.SessionTimeoutOptions.From(builder.Configuration);
builder.Services.AddSingleton(sessionTimeout);

// Cookie authentication — unauthenticated users are sent to the login page.
builder.Services
    .AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options => TelecomWebCore.Services.AuthCookieSetup.Configure(options, sessionTimeout));
builder.Services.AddAuthorization(options =>
{
    // Require an authenticated user for EVERY endpoint by default. Actions/controllers
    // that must be public (e.g. the login page) opt out with [AllowAnonymous].
    options.FallbackPolicy = new Microsoft.AspNetCore.Authorization.AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .Build();
});

var app = builder.Build();

if (!app.Environment.IsDevelopment())
{
    // Minimal production error response (no Home controller in this clean project).
    app.UseExceptionHandler(errApp =>
    {
        errApp.Run(async context =>
        {
            context.Response.StatusCode = 500;
            context.Response.ContentType = "text/plain";
            await context.Response.WriteAsync("An error occurred. Please try again.");
        });
    });
    app.UseHsts();
}

app.UseHttpsRedirection();
app.UseStaticFiles();
app.UseRouting();

app.UseAuthentication();
app.UseAuthorization();

// Prevent the browser from caching dynamic (controller/view) responses. Without this a
// user could press Back and see an authenticated page from cache after logging out or
// after the auth cookie expired. Static files already passed through UseStaticFiles above.
app.Use(async (context, next) =>
{
    context.Response.OnStarting(() =>
    {
        var headers = context.Response.Headers;
        headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0";
        headers["Pragma"] = "no-cache";
        headers["Expires"] = "0";
        return Task.CompletedTask;
    });
    await next();
});

// Default route: land on the login page. The TelecomDataService backend now runs inside
// appliedenergyapi and is reached through the ApiGateway (DataService:BaseUrl -> gateway).
app.MapControllerRoute(
    name: "default",
    pattern: "{controller=Account}/{action=Login}/{id?}");

app.Run();
