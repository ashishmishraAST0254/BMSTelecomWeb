using System.Net.Http.Json;
using System.Text.Json;

namespace TelecomWebCore.Services.Microservice;

/// <summary>
/// Calls the appliedenergyapi microservices through the Ocelot ApiGateway. Uses a named
/// <see cref="HttpClient"/> from <see cref="IHttpClientFactory"/>. It translates the
/// microservice contracts (POST /api/User/GetAuthorization, POST /api/User/GetAccess,
/// GET /api/auth/GetToken — all wrapped in a BaseResponse envelope) into the same friendly
/// result shapes TelecomDataService exposes, so controllers can consume either client.
///
/// This is additive: it does NOT touch the existing TelecomDataService client/flow.
///
/// NOTE: The GetAuthorization/GetAccess payloads are stored-procedure driven on the server,
/// so field names (user id, display name, menu columns) are mapped by trying common variants
/// and the full response is kept in RawJson. Adjust the field lists below once a live
/// response shape is confirmed.
/// </summary>
public sealed class MicroserviceClient : IMicroserviceClient
{
    public const string HttpClientName = "Microservice";

    private static readonly JsonSerializerOptions JsonOpts =
        new(JsonSerializerDefaults.Web); // camelCase, case-insensitive

    private readonly IHttpClientFactory _httpFactory;
    private readonly MicroserviceOptions _options;
    private readonly ILogger<MicroserviceClient> _logger;

    public MicroserviceClient(
        IHttpClientFactory httpFactory,
        Microsoft.Extensions.Options.IOptions<MicroserviceOptions> options,
        ILogger<MicroserviceClient> logger)
    {
        _httpFactory = httpFactory;
        _options = options.Value;
        _logger = logger;
    }

    public async Task<MicroserviceLoginResult> LoginAsync(string username, string password, CancellationToken ct)
    {
        var failed = new MicroserviceLoginResult { Success = false };
        if (string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(password))
            return failed;

        var env = await PostEnvelopeAsync("api/User/GetAuthorization",
            new MsUserAuthorizationRequest { UserName = username, Password = password }, ct, "Login")
            .ConfigureAwait(false);

        failed.RawJson = env.RawJson;
        failed.Message = env.Message;

        if (!env.Success || env.Response is null || env.Response.Data.ValueKind != JsonValueKind.Object)
            return failed;

        var data = env.Response.Data;

        return new MicroserviceLoginResult
        {
            Success = true,
            UserId = GetLong(data, "UserId", "userId", "user_id", "Id", "id"),
            Username = FirstString(data, "UserName", "username", "Username") ?? username,
            DisplayName = FirstString(data, "DisplayName", "displayName", "display_name", "Name", "name") ?? username,
            Message = env.Message,
            RawJson = env.RawJson
        };
    }

    public async Task<IReadOnlyList<MicroserviceMenuItem>> GetMenuAsync(string userId, CancellationToken ct)
    {
        var empty = (IReadOnlyList<MicroserviceMenuItem>)Array.Empty<MicroserviceMenuItem>();

        var env = await PostEnvelopeAsync("api/User/GetAccess",
            new MsUserAccessRequest { UserId = userId }, ct, "GetMenu").ConfigureAwait(false);

        if (!env.Success || env.Response is null)
            return empty;

        // The access payload may be an array of menu rows, or an object containing a
        // "menu"/"access" array. Try both; fall back to empty.
        var data = env.Response.Data;
        JsonElement arr;

        if (data.ValueKind == JsonValueKind.Array)
            arr = data;
        else if (data.ValueKind == JsonValueKind.Object &&
                 (TryProp(data, out arr, "menu", "Menu", "menuItems", "access", "Access", "menus")))
        {
            // arr set by TryProp
        }
        else
            return empty;

        if (arr.ValueKind != JsonValueKind.Array)
            return empty;

        var flat = new List<MicroserviceMenuItem>();
        foreach (var row in arr.EnumerateArray())
        {
            if (row.ValueKind != JsonValueKind.Object) continue;
            flat.Add(new MicroserviceMenuItem
            {
                Id = (int)GetLong(row, "Id", "id", "menuId", "menu_id"),
                Title = FirstString(row, "Title", "title", "menuName", "menu_name", "Name", "name") ?? "",
                Path = FirstString(row, "Path", "path", "url", "Url") is string p && !string.IsNullOrWhiteSpace(p) ? p : "#",
                Icon = FirstString(row, "Icon", "icon"),
                ParentId = GetNullableInt(row, "ParentId", "parentId", "parent_id"),
                SortOrder = (int)GetLong(row, "SortOrder", "sortOrder", "sort_order")
            });
        }

        return BuildTree(flat);
    }

    public async Task<MicroserviceResult> GetAccessAsync(MsUserAccessRequest request, CancellationToken ct)
        => await PostEnvelopeAsync("api/User/GetAccess", request, ct, "GetAccess").ConfigureAwait(false);

    public async Task<MicroserviceTokenResult> GetTokenAsync(string userId, string password, string? email, CancellationToken ct)
    {
        var failed = new MicroserviceTokenResult { Success = false };
        if (string.IsNullOrWhiteSpace(userId) || string.IsNullOrWhiteSpace(password))
            return failed;

        try
        {
            using var client = _httpFactory.CreateClient(HttpClientName);
            var relative = "api/auth/GetToken"
                + (string.IsNullOrWhiteSpace(email) ? "" : "?Email=" + Uri.EscapeDataString(email));

            using var req = new HttpRequestMessage(HttpMethod.Get, relative);
            // AuthApi reads credentials from headers; the gateway forwards these.
            req.Headers.TryAddWithoutValidation("UserId", userId);
            req.Headers.TryAddWithoutValidation("Password", password);
            req.Headers.TryAddWithoutValidation("SecretKey", _options.SecretKey);

            using var resp = await client.SendAsync(req, ct).ConfigureAwait(false);
            if (!resp.IsSuccessStatusCode)
                return failed;

            var body = await resp.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
            return ParseTokenEnvelope(body);
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            _logger.LogError(ex, "GetToken call to microservice gateway failed.");
            return failed;
        }
    }

    public async Task<MicroserviceTokenResult> RefreshTokenAsync(string refreshToken, CancellationToken ct)
    {
        var failed = new MicroserviceTokenResult { Success = false };
        if (string.IsNullOrWhiteSpace(refreshToken))
            return failed;

        try
        {
            using var client = _httpFactory.CreateClient(HttpClientName);
            var relative = "api/auth/refresh?RefreshToken=" + Uri.EscapeDataString(refreshToken);
            using var resp = await client.GetAsync(relative, ct).ConfigureAwait(false);
            if (!resp.IsSuccessStatusCode)
                return failed;

            var body = await resp.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
            return ParseTokenEnvelope(body);
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Refresh token call to microservice gateway failed.");
            return failed;
        }
    }

    public async Task<MicroserviceResult> SendAuthorizedAsync(HttpMethod method, string relativeUrl, object? body,
        string accessToken, CancellationToken ct)
    {
        var result = new MicroserviceResult { Success = false };
        try
        {
            using var client = _httpFactory.CreateClient(HttpClientName);
            using var req = new HttpRequestMessage(method, relativeUrl);
            if (!string.IsNullOrWhiteSpace(accessToken))
                req.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", accessToken);
            if (body is not null)
                req.Content = JsonContent.Create(body);

            using var resp = await client.SendAsync(req, ct).ConfigureAwait(false);
            var raw = await resp.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
            result.RawJson = raw;

            if (!resp.IsSuccessStatusCode)
            {
                result.Message = $"Request failed ({(int)resp.StatusCode}).";
                return result;
            }

            if (!string.IsNullOrWhiteSpace(raw))
            {
                try { result.Response = JsonSerializer.Deserialize<MsBaseResponse>(raw, JsonOpts); }
                catch { /* non-envelope body; RawJson still available */ }
            }
            result.Success = true;
            result.Message = result.Response?.Message;
            return result;
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Authorized {Method} {Url} to microservice gateway failed.", method, relativeUrl);
            result.Message = "Request failed.";
            return result;
        }
    }

    /// <summary>Parses the AuthApi token envelope { data: { AccessToken, RefreshToken, Expires } }.</summary>
    private MicroserviceTokenResult ParseTokenEnvelope(string body)
    {
        var failed = new MicroserviceTokenResult { Success = false };
        if (string.IsNullOrWhiteSpace(body))
            return failed;
        try
        {
            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;
            if (!TryProp(root, out var data, "data", "Data") || data.ValueKind != JsonValueKind.Object)
                return failed;

            var token = FirstString(data, "AccessToken", "accessToken") ?? "";
            if (string.IsNullOrEmpty(token))
                return failed;

            return new MicroserviceTokenResult
            {
                Success = true,
                AccessToken = token,
                RefreshToken = FirstString(data, "RefreshToken", "refreshToken") ?? "",
                ExpiresInSeconds = (int)GetLong(data, "Expires", "expires", "expiresInSeconds")
            };
        }
        catch
        {
            return failed;
        }
    }

    // ---------------- helpers ----------------

    private async Task<MicroserviceResult> PostEnvelopeAsync(string relativeUrl, object body,
        CancellationToken ct, string actionLabel)
    {
        var result = new MicroserviceResult { Success = false };
        try
        {
            using var client = _httpFactory.CreateClient(HttpClientName);
            using var req = new HttpRequestMessage(HttpMethod.Post, relativeUrl)
            {
                Content = JsonContent.Create(body)
            };

            using var resp = await client.SendAsync(req, ct).ConfigureAwait(false);
            var raw = await resp.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
            result.RawJson = raw;

            if (!resp.IsSuccessStatusCode)
            {
                result.Message = $"{actionLabel} failed ({(int)resp.StatusCode}).";
                return result;
            }

            if (!string.IsNullOrWhiteSpace(raw))
            {
                var env = JsonSerializer.Deserialize<MsBaseResponse>(raw, JsonOpts);
                result.Response = env;
                result.Success = env != null &&
                    (string.Equals(env.Status, "success", StringComparison.OrdinalIgnoreCase)
                     || env.StatusCode == 200 || env.StatusCode == 1);
                result.Message = env?.Message;
            }
            else
            {
                result.Success = true; // empty but 2xx
            }

            return result;
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            _logger.LogError(ex, "{Action} ({Url}) to microservice gateway failed.", actionLabel, relativeUrl);
            result.Message = $"{actionLabel} failed.";
            return result;
        }
    }

    /// <summary>Flat list -> parent/child tree ordered by SortOrder then Title (mirrors MenuService).</summary>
    private static IReadOnlyList<MicroserviceMenuItem> BuildTree(List<MicroserviceMenuItem> items)
    {
        var byId = new Dictionary<int, MicroserviceMenuItem>();
        foreach (var i in items) byId[i.Id] = i;

        var roots = new List<MicroserviceMenuItem>();
        foreach (var item in items)
        {
            if (item.ParentId.HasValue && byId.TryGetValue(item.ParentId.Value, out var parent) && parent != item)
                parent.Children.Add(item);
            else
                roots.Add(item);
        }

        void Sort(List<MicroserviceMenuItem> list)
        {
            list.Sort((a, b) =>
            {
                int c = a.SortOrder.CompareTo(b.SortOrder);
                return c != 0 ? c : string.Compare(a.Title, b.Title, StringComparison.OrdinalIgnoreCase);
            });
            foreach (var i in list)
                if (i.Children.Count > 0) Sort(i.Children);
        }
        Sort(roots);

        return roots;
    }

    private static bool TryProp(JsonElement obj, out JsonElement value, params string[] names)
    {
        foreach (var n in names)
        {
            if (obj.TryGetProperty(n, out value))
                return true;
        }
        value = default;
        return false;
    }

    private static string? FirstString(JsonElement obj, params string[] names)
    {
        foreach (var n in names)
        {
            if (obj.TryGetProperty(n, out var v))
            {
                if (v.ValueKind == JsonValueKind.String) return v.GetString();
                if (v.ValueKind == JsonValueKind.Number) return v.ToString();
            }
        }
        return null;
    }

    private static long GetLong(JsonElement obj, params string[] names)
    {
        foreach (var n in names)
        {
            if (obj.TryGetProperty(n, out var v))
            {
                if (v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out var l)) return l;
                if (v.ValueKind == JsonValueKind.String && long.TryParse(v.GetString(), out var sl)) return sl;
            }
        }
        return 0;
    }

    private static int? GetNullableInt(JsonElement obj, params string[] names)
    {
        foreach (var n in names)
        {
            if (obj.TryGetProperty(n, out var v))
            {
                if (v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var i)) return i;
                if (v.ValueKind == JsonValueKind.String && int.TryParse(v.GetString(), out var si)) return si;
                if (v.ValueKind == JsonValueKind.Null) return null;
            }
        }
        return null;
    }
}
