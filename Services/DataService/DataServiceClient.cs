using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace TelecomWebCore.Services.DataService;

/// <summary>
/// Typed HTTP client for TelecomDataService. Every call first gets a service token
/// (client-credentials, cached until shortly before it expires) and sends it as a Bearer
/// header. Failures are logged and turned into empty lists / failed results so the UI
/// degrades gracefully instead of throwing.
/// </summary>
public sealed class DataServiceClient : IDataServiceClient
{
    public const string HttpClientName = "TelecomDataService";
    public const string RetryMessage = "The service is temporarily unavailable. Please try again in a few moments.";

    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);

    private readonly IHttpClientFactory _httpFactory;
    private readonly DataServiceOptions _options;
    private readonly ILogger<DataServiceClient> _logger;

    // Service token shared by all requests (refreshed 30 s before expiry).
    private static string _token = "";
    private static DateTimeOffset _tokenExpiresUtc = DateTimeOffset.MinValue;
    private static readonly SemaphoreSlim _tokenLock = new(1, 1);

    public DataServiceClient(IHttpClientFactory httpFactory, IOptions<DataServiceOptions> options, ILogger<DataServiceClient> logger)
    {
        _httpFactory = httpFactory;
        _options = options.Value;
        _logger = logger;
    }

    // ==================== Login / registration ====================

    public async Task<DataServiceLoginResult> LoginAsync(string username, string password, CancellationToken ct)
    {
        var failed = new DataServiceLoginResult { Success = false };
        if (string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(password))
            return failed;

        try
        {
            var token = await GetTokenAsync(ct).ConfigureAwait(false);
            if (string.IsNullOrEmpty(token)) return failed;

            using var client = _httpFactory.CreateClient(HttpClientName);
            using var req = new HttpRequestMessage(HttpMethod.Post, "api/user/login")
            {
                Content = JsonContent.Create(new { username, password })
            };
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

            using var resp = await client.SendAsync(req, ct).ConfigureAwait(false);
            if (resp.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden) return failed;
            if (!resp.IsSuccessStatusCode) return failed;

            return await resp.Content.ReadFromJsonAsync<DataServiceLoginResult>(JsonOpts, ct).ConfigureAwait(false) ?? failed;
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            _logger.LogError(ex, "User login call to TelecomDataService failed.");
            return failed;
        }
    }

    public async Task<DataServiceRegisterResult> RegisterUserAsync(RegisterUserInput input, CancellationToken ct)
    {
        var failed = new DataServiceRegisterResult { Success = false, Message = "Registration failed." };
        if (input is null || string.IsNullOrWhiteSpace(input.Username))
        {
            failed.Message = "Username is required.";
            return failed;
        }

        try
        {
            var token = await GetTokenAsync(ct).ConfigureAwait(false);
            if (string.IsNullOrEmpty(token)) return failed;

            using var client = _httpFactory.CreateClient(HttpClientName);
            using var req = new HttpRequestMessage(HttpMethod.Post, "api/user/register")
            {
                Content = JsonContent.Create(new
                {
                    username = input.Username,
                    displayName = input.DisplayName,
                    email = input.Email,
                    countryCode = input.CountryCode,
                    contactNo = input.ContactNo
                })
            };
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

            using var resp = await client.SendAsync(req, ct).ConfigureAwait(false);
            return await resp.Content.ReadFromJsonAsync<DataServiceRegisterResult>(JsonOpts, ct).ConfigureAwait(false) ?? failed;
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            _logger.LogError(ex, "User register call to TelecomDataService failed.");
            return failed;
        }
    }

    // ==================== Battery Digital Twin / site search ====================

    /// <summary>Raw JSON document of the Battery Digital Twin (empty string on failure).</summary>
    public Task<string> GetBatteryDigitalTwinAsync(string? siteId, CancellationToken ct)
        => GetRawJsonAsync(
            "api/battery-digital-twin" + (string.IsNullOrWhiteSpace(siteId) ? "" : "?siteId=" + Uri.EscapeDataString(siteId)),
            "Battery Digital Twin", ct);

    /// <summary>Raw JSON site typeahead matches (empty string on failure).</summary>
    public Task<string> SearchSitesAsync(string? term, CancellationToken ct)
        => GetRawJsonAsync("api/battery-digital-twin/sites?term=" + Uri.EscapeDataString(term ?? ""), "Site search", ct);

    // ==================== Live Site Operations ====================

    public Task<string> GetSiteOperationalDataAsync(int siteId, DateTime fromDate, DateTime toDate, CancellationToken ct)
        => GetSiteOperationsJsonAsync("api/site-operations/data", "Site Operational Data", siteId, fromDate, toDate, ct);

    public Task<string> GetRawFeedLogAsync(int siteId, DateTime fromDate, DateTime toDate, CancellationToken ct)
        => GetSiteOperationsJsonAsync("api/site-operations/raw-feed", "Raw Feed Log", siteId, fromDate, toDate, ct);

    /// <summary>Shared GET for the site + date-range endpoints; returns the raw JSON or "".</summary>
    private Task<string> GetSiteOperationsJsonAsync(string path, string what, int siteId, DateTime fromDate, DateTime toDate, CancellationToken ct)
    {
        var inv = CultureInfo.InvariantCulture;
        var relative = path + "?siteId=" + siteId.ToString(inv)
                     + "&fromDate=" + fromDate.ToString("yyyy-MM-dd", inv)
                     + "&toDate=" + toDate.ToString("yyyy-MM-dd", inv);
        return GetRawJsonAsync(relative, what, ct);
    }

    // ==================== Menu ====================

    public async Task<IReadOnlyList<MenuItem>> GetMenuAsync(long userId, CancellationToken ct)
    {
        IReadOnlyList<MenuItem> empty = Array.Empty<MenuItem>();
        try
        {
            var token = await GetTokenAsync(ct).ConfigureAwait(false);
            if (string.IsNullOrEmpty(token)) return empty;

            using var client = _httpFactory.CreateClient(HttpClientName);
            using var req = new HttpRequestMessage(HttpMethod.Get, $"api/user/{userId}/menu");
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

            using var resp = await client.SendAsync(req, ct).ConfigureAwait(false);
            if (!resp.IsSuccessStatusCode) return empty;

            return await resp.Content.ReadFromJsonAsync<List<MenuItem>>(JsonOpts, ct).ConfigureAwait(false) ?? empty;
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Menu call to TelecomDataService failed for user {UserId}.", userId);
            return empty;
        }
    }

    // ==================== User administration ====================

    public Task<IReadOnlyList<UserDto>> GetUsersAsync(CancellationToken ct)
        => GetListAsync<UserDto>("api/users", ct);

    public Task<UserDto?> GetUserAsync(long userId, CancellationToken ct)
        => GetOneAsync<UserDto>($"api/users/{userId}", ct);

    public Task<UserOperationResult> UpdateUserAsync(UserUpdateRequest request, CancellationToken ct)
        => SendJsonAsync<UserOperationResult>(HttpMethod.Put, $"api/users/{request.UserId}", request, ct, "Update user");

    public Task<UserOperationResult> ResetPasswordAsync(long userId, CancellationToken ct)
        => SendJsonAsync<UserOperationResult>(HttpMethod.Post, $"api/users/{userId}/reset-password", null, ct, "Reset password");

    public Task<IReadOnlyList<int>> GetUserRoleIdsAsync(long userId, CancellationToken ct)
        => GetListAsync<int>($"api/users/{userId}/roles", ct);

    public Task<IReadOnlyList<int>> GetUserClientIdsAsync(long userId, CancellationToken ct)
        => GetListAsync<int>($"api/users/{userId}/clients", ct);

    public Task<UserOperationResult> SetUserAccessAsync(long userId, IEnumerable<int> roleIds, IEnumerable<int> clientIds, CancellationToken ct)
        => SendJsonAsync<UserOperationResult>(HttpMethod.Put, $"api/users/{userId}/access",
            new { userId, roleIds = roleIds.ToList(), clientIds = clientIds.ToList() }, ct, "Set access");

    // ==================== Role administration ====================

    public Task<IReadOnlyList<RoleDto>> GetRolesAsync(CancellationToken ct)
        => GetListAsync<RoleDto>("api/roles", ct);

    public Task<RoleDto?> GetRoleAsync(int roleId, CancellationToken ct)
        => GetOneAsync<RoleDto>($"api/roles/{roleId}", ct);

    public Task<RoleOperationResult> CreateRoleAsync(RoleCreateRequest request, CancellationToken ct)
        => SendJsonAsync<RoleOperationResult>(HttpMethod.Post, "api/roles", request, ct, "Create role");

    public Task<RoleOperationResult> UpdateRoleAsync(RoleUpdateRequest request, CancellationToken ct)
        => SendJsonAsync<RoleOperationResult>(HttpMethod.Put, $"api/roles/{request.Id}", request, ct, "Update role");

    public Task<IReadOnlyList<int>> GetRoleMenuIdsAsync(int roleId, CancellationToken ct)
        => GetListAsync<int>($"api/roles/{roleId}/menus", ct);

    public Task<RoleOperationResult> AssignMenusAsync(int roleId, IEnumerable<int> menuIds, CancellationToken ct)
        => SendJsonAsync<RoleOperationResult>(HttpMethod.Put, $"api/roles/{roleId}/menus",
            new { roleId, menuIds = menuIds.ToList() }, ct, "Assign menus");

    public Task<IReadOnlyList<MenuItem>> GetAllMenusAsync(CancellationToken ct)
        => GetListAsync<MenuItem>("api/roles/menus/all", ct);

    // ==================== Client master administration ====================

    public Task<IReadOnlyList<ClientDto>> GetClientsAsync(CancellationToken ct)
        => GetListAsync<ClientDto>("api/clients", ct);

    public Task<ClientDto?> GetClientAsync(int clientId, CancellationToken ct)
        => GetOneAsync<ClientDto>($"api/clients/{clientId}", ct);

    public Task<ClientOperationResult> CreateClientAsync(ClientCreateRequest request, CancellationToken ct)
        => SendJsonAsync<ClientOperationResult>(HttpMethod.Post, "api/clients", request, ct, "Create client");

    public Task<ClientOperationResult> UpdateClientAsync(ClientUpdateRequest request, CancellationToken ct)
        => SendJsonAsync<ClientOperationResult>(HttpMethod.Put, $"api/clients/{request.Id}", request, ct, "Update client");

    // ==================== Location master administration ====================

    public Task<IReadOnlyList<LocationDto>> GetLocationsAsync(CancellationToken ct)
        => GetListAsync<LocationDto>("api/locations", ct);

    public Task<LocationDto?> GetLocationAsync(int locationId, CancellationToken ct)
        => GetOneAsync<LocationDto>($"api/locations/{locationId}", ct);

    public Task<LocationOperationResult> CreateLocationAsync(LocationCreateRequest request, CancellationToken ct)
        => SendJsonAsync<LocationOperationResult>(HttpMethod.Post, "api/locations", request, ct, "Create location");

    public Task<LocationOperationResult> UpdateLocationAsync(LocationUpdateRequest request, CancellationToken ct)
        => SendJsonAsync<LocationOperationResult>(HttpMethod.Put, $"api/locations/{request.Id}", request, ct, "Update location");

    // ==================== Equipment master ====================

    public Task<IReadOnlyList<EquipmentMasterDto>> GetEquipmentMasterAsync(string type, CancellationToken ct)
    {
        var t = EquipmentMasterTypes.Normalize(type);
        return t is null
            ? Task.FromResult<IReadOnlyList<EquipmentMasterDto>>(Array.Empty<EquipmentMasterDto>())
            : GetListAsync<EquipmentMasterDto>($"api/equipment-master/{t}", ct);
    }

    public Task<EquipmentMasterOperationResult> SaveEquipmentMasterAsync(string type, EquipmentMasterSaveRequest request, CancellationToken ct)
    {
        var t = EquipmentMasterTypes.Normalize(type);
        if (t is null)
            return Task.FromResult(new EquipmentMasterOperationResult { Success = false, Message = "Unknown master type." });
        return request.Id > 0
            ? SendJsonAsync<EquipmentMasterOperationResult>(HttpMethod.Put, $"api/equipment-master/{t}/{request.Id}", request, ct, "Update equipment master")
            : SendJsonAsync<EquipmentMasterOperationResult>(HttpMethod.Post, $"api/equipment-master/{t}", request, ct, "Create equipment master");
    }

    // ==================== Site equipment ====================

    public Task<IReadOnlyList<SiteEquipmentDto>> GetSiteEquipmentAsync(int siteId, CancellationToken ct)
        => GetListAsync<SiteEquipmentDto>($"api/site-equipment?siteId={siteId}", ct);

    public Task<IReadOnlyList<SiteEquipmentSerialDto>> GetSiteEquipmentSerialsAsync(int siteEquipmentId, CancellationToken ct)
        => GetListAsync<SiteEquipmentSerialDto>($"api/site-equipment/{siteEquipmentId}/serials", ct);

    public Task<SiteEquipmentOperationResult> SaveSiteEquipmentAsync(SiteEquipmentSaveRequest request, CancellationToken ct)
        => request.Id > 0
            ? SendJsonAsync<SiteEquipmentOperationResult>(HttpMethod.Put, $"api/site-equipment/{request.Id}", request, ct, "Update site equipment")
            : SendJsonAsync<SiteEquipmentOperationResult>(HttpMethod.Post, "api/site-equipment", request, ct, "Create site equipment");

    public Task<SiteEquipmentOperationResult> SetSiteEquipmentStatusAsync(int siteEquipmentId, SiteEquipmentStatusRequest request, CancellationToken ct)
        => SendJsonAsync<SiteEquipmentOperationResult>(HttpMethod.Put, $"api/site-equipment/{siteEquipmentId}/status", request, ct, "Update site equipment status");

    // ==================== Site management ====================

    public Task<IReadOnlyList<SiteAdminDto>> SearchSiteListAsync(SiteSearchRequest request, CancellationToken ct)
        => GetListAsync<SiteAdminDto>(
            $"api/sites?siteId={request.SiteId}&clientId={request.ClientId}&locationId={request.LocationId}" +
            $"&activeOnly={(request.ActiveOnly ? "true" : "false")}&term={Uri.EscapeDataString(request.Term ?? "")}", ct);

    public Task<SiteAdminDto?> GetSiteAsync(int siteId, CancellationToken ct)
        => GetOneAsync<SiteAdminDto>($"api/sites/{siteId}", ct);

    public Task<SiteLookupsDto?> GetSiteLookupsAsync(CancellationToken ct)
        => GetOneAsync<SiteLookupsDto>("api/sites/lookups", ct);

    public Task<SiteOperationResult> SaveSiteAsync(SiteSaveRequest request, CancellationToken ct)
        => request.Id > 0
            ? SendJsonAsync<SiteOperationResult>(HttpMethod.Put, $"api/sites/{request.Id}", request, ct, "Update site")
            : SendJsonAsync<SiteOperationResult>(HttpMethod.Post, "api/sites", request, ct, "Create site");

    // ==================== Forgot password (self-service) ====================

    public Task<VerifyIdentityResult> VerifyIdentityAsync(VerifyIdentityRequest request, CancellationToken ct)
        => SendJsonAsync<VerifyIdentityResult>(HttpMethod.Post, "api/user/forgot/verify", request, ct, "Verify identity");

    public Task<ResetOwnPasswordResult> ResetOwnPasswordAsync(ResetOwnPasswordRequest request, CancellationToken ct)
        => SendJsonAsync<ResetOwnPasswordResult>(HttpMethod.Post, "api/user/forgot/reset", request, ct, "Reset password");

    // ==================== Private helpers ====================

    /// <summary>GET returning the response body as a string ("" on any failure).</summary>
    private async Task<string> GetRawJsonAsync(string relativeUrl, string what, CancellationToken ct)
    {
        try
        {
            var token = await GetTokenAsync(ct).ConfigureAwait(false);
            if (string.IsNullOrEmpty(token)) return "";

            using var client = _httpFactory.CreateClient(HttpClientName);
            using var req = new HttpRequestMessage(HttpMethod.Get, relativeUrl);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

            using var resp = await client.SendAsync(req, ct).ConfigureAwait(false);
            if (!resp.IsSuccessStatusCode) return "";

            return await resp.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            _logger.LogError(ex, "{What} call to TelecomDataService failed.", what);
            return "";
        }
    }

    /// <summary>GET a JSON array; returns an empty list on any failure.</summary>
    private async Task<IReadOnlyList<T>> GetListAsync<T>(string relativeUrl, CancellationToken ct)
    {
        IReadOnlyList<T> empty = Array.Empty<T>();
        try
        {
            var token = await GetTokenAsync(ct).ConfigureAwait(false);
            if (string.IsNullOrEmpty(token)) return empty;

            using var client = _httpFactory.CreateClient(HttpClientName);
            using var req = new HttpRequestMessage(HttpMethod.Get, relativeUrl);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

            using var resp = await client.SendAsync(req, ct).ConfigureAwait(false);
            if (!resp.IsSuccessStatusCode) return empty;

            return await resp.Content.ReadFromJsonAsync<List<T>>(JsonOpts, ct).ConfigureAwait(false) ?? empty;
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            _logger.LogError(ex, "GET {Url} to TelecomDataService failed.", relativeUrl);
            return empty;
        }
    }

    /// <summary>GET a single JSON object; returns null on 404 or any failure.</summary>
    private async Task<T?> GetOneAsync<T>(string relativeUrl, CancellationToken ct)
    {
        try
        {
            var token = await GetTokenAsync(ct).ConfigureAwait(false);
            if (string.IsNullOrEmpty(token)) return default;

            using var client = _httpFactory.CreateClient(HttpClientName);
            using var req = new HttpRequestMessage(HttpMethod.Get, relativeUrl);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

            using var resp = await client.SendAsync(req, ct).ConfigureAwait(false);
            if (!resp.IsSuccessStatusCode) return default;

            return await resp.Content.ReadFromJsonAsync<T>(JsonOpts, ct).ConfigureAwait(false);
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            _logger.LogError(ex, "GET {Url} to TelecomDataService failed.", relativeUrl);
            return default;
        }
    }

    /// <summary>
    /// POST/PUT a JSON body and read the operation-result DTO from the response (the API
    /// returns the same shape for 200 and 400). Any failure becomes Success=false + Message.
    /// </summary>
    private async Task<T> SendJsonAsync<T>(HttpMethod method, string relativeUrl, object? body,
        CancellationToken ct, string actionLabel) where T : new()
    {
        try
        {
            var token = await GetTokenAsync(ct).ConfigureAwait(false);
            if (string.IsNullOrEmpty(token))
                return FailResult<T>("Service unavailable.");

            using var client = _httpFactory.CreateClient(HttpClientName);
            using var req = new HttpRequestMessage(method, relativeUrl);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            if (body is not null) req.Content = JsonContent.Create(body);

            using var resp = await client.SendAsync(req, ct).ConfigureAwait(false);
            if (resp.StatusCode == HttpStatusCode.ServiceUnavailable)
                return FailResult<T>(RetryMessage);

            var result = await resp.Content.ReadFromJsonAsync<T>(JsonOpts, ct).ConfigureAwait(false);
            return result ?? FailResult<T>($"{actionLabel} failed.");
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            _logger.LogError(ex, "{Action} ({Url}) to TelecomDataService failed.", actionLabel, relativeUrl);
            return FailResult<T>($"{actionLabel} failed.");
        }
    }

    /// <summary>Builds a failed operation-result DTO (sets Success=false + Message if present).</summary>
    private static T FailResult<T>(string message) where T : new()
    {
        var t = new T();
        var type = typeof(T);
        type.GetProperty("Success")?.SetValue(t, false);
        type.GetProperty("Message")?.SetValue(t, message);
        return t;
    }

    /// <summary>Client-credentials service token, cached and refreshed 30 s before expiry.</summary>
    private async Task<string> GetTokenAsync(CancellationToken ct)
    {
        if (!string.IsNullOrEmpty(_token) && DateTimeOffset.UtcNow < _tokenExpiresUtc.AddSeconds(-30))
            return _token;

        await _tokenLock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (!string.IsNullOrEmpty(_token) && DateTimeOffset.UtcNow < _tokenExpiresUtc.AddSeconds(-30))
                return _token;

            using var client = _httpFactory.CreateClient(HttpClientName);
            using var resp = await client.PostAsJsonAsync("api/auth/token",
                new { clientId = _options.ClientId, clientSecret = _options.ClientSecret }, ct).ConfigureAwait(false);
            if (!resp.IsSuccessStatusCode)
            {
                _logger.LogWarning("Token request to TelecomDataService returned {Status}.", (int)resp.StatusCode);
                return "";
            }

            using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync(ct).ConfigureAwait(false));
            var root = doc.RootElement;
            _token = root.TryGetProperty("accessToken", out var at) ? at.GetString() ?? "" : "";
            var expiresIn = root.TryGetProperty("expiresInSeconds", out var ex) ? ex.GetInt32() : 3600;
            _tokenExpiresUtc = DateTimeOffset.UtcNow.AddSeconds(expiresIn);
            return _token;
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to obtain token from TelecomDataService.");
            return "";
        }
        finally
        {
            _tokenLock.Release();
        }
    }
}
