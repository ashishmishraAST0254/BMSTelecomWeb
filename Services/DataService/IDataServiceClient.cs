namespace TelecomWebCore.Services.DataService;

/// <summary>
/// Client abstraction for the TelecomDataService microservice. Handles JWT auth and
/// returns the raw JSON payloads so controllers can proxy them to the browser unchanged.
/// </summary>
public interface IDataServiceClient
{
    /// <summary>
    /// Validates user credentials against the microservice (POST /api/user/login).
    /// Returns a result with Success=false when credentials are invalid or the service
    /// is unavailable.
    /// </summary>
    Task<DataServiceLoginResult> LoginAsync(string username, string password, CancellationToken ct);

    /// <summary>
    /// Registers a user (POST /api/user/register). The microservice auto-generates the
    /// password; it is returned once in the result for the admin to share.
    /// </summary>
    Task<DataServiceRegisterResult> RegisterUserAsync(RegisterUserInput input, CancellationToken ct);

    /// <summary>
    /// GET /api/battery-digital-twin -> the full Battery Digital Twin dashboard JSON
    /// (camelCase). Returns an empty string if the service/token is unavailable.
    /// </summary>
    Task<string> GetBatteryDigitalTwinAsync(string? siteId, CancellationToken ct);

    /// <summary>
    /// GET /api/battery-digital-twin/sites?term=... -> site typeahead matches
    /// (id/customerSiteId/siteName) as raw JSON. Empty string when unavailable.
    /// </summary>
    Task<string> SearchSitesAsync(string? term, CancellationToken ct);

    /// <summary>
    /// GET /api/site-operations/data?siteId=&amp;fromDate=&amp;toDate= -> Site Operational Data rows
    /// for one site and an inclusive date range, as raw JSON (an array of objects whose keys
    /// are the SP's column names). Passed through so the grid can build its columns
    /// dynamically. Empty string when the service/token is unavailable.
    /// </summary>
    /// <param name="siteId">Backend site Id (tblSite.Id).</param>
    Task<string> GetSiteOperationalDataAsync(int siteId, DateTime fromDate, DateTime toDate, CancellationToken ct);

    /// <summary>
    /// GET /api/site-operations/raw-feed?siteId=&amp;fromDate=&amp;toDate= -> Raw Feed Log rows for one
    /// site and an inclusive date range, as raw JSON (array of objects keyed by the SP's column
    /// names). Empty string when the service/token is unavailable.
    /// </summary>
    /// <param name="siteId">Backend site Id (tblSite.Id).</param>
    Task<string> GetRawFeedLogAsync(int siteId, DateTime fromDate, DateTime toDate, CancellationToken ct);

    /// <summary>
    /// GET /api/user/{userId}/menu -> the active, role-permitted navigation menu for the
    /// user as a parent/child tree. Returns an empty list if the service/token is
    /// unavailable.
    /// </summary>
    Task<IReadOnlyList<MenuItem>> GetMenuAsync(long userId, CancellationToken ct);

    // -------------------- User administration --------------------
    Task<IReadOnlyList<UserDto>> GetUsersAsync(CancellationToken ct);
    Task<UserDto?> GetUserAsync(long userId, CancellationToken ct);
    Task<UserOperationResult> UpdateUserAsync(UserUpdateRequest request, CancellationToken ct);
    Task<UserOperationResult> ResetPasswordAsync(long userId, CancellationToken ct);
    Task<IReadOnlyList<int>> GetUserRoleIdsAsync(long userId, CancellationToken ct);
    Task<IReadOnlyList<int>> GetUserClientIdsAsync(long userId, CancellationToken ct);
    /// <summary>Replace the user's roles AND clients in one call (combined access).</summary>
    Task<UserOperationResult> SetUserAccessAsync(long userId, IEnumerable<int> roleIds, IEnumerable<int> clientIds, CancellationToken ct);

    // -------------------- Role administration --------------------
    Task<IReadOnlyList<RoleDto>> GetRolesAsync(CancellationToken ct);
    Task<RoleDto?> GetRoleAsync(int roleId, CancellationToken ct);
    Task<RoleOperationResult> CreateRoleAsync(RoleCreateRequest request, CancellationToken ct);
    Task<RoleOperationResult> UpdateRoleAsync(RoleUpdateRequest request, CancellationToken ct);
    Task<IReadOnlyList<int>> GetRoleMenuIdsAsync(int roleId, CancellationToken ct);
    Task<RoleOperationResult> AssignMenusAsync(int roleId, IEnumerable<int> menuIds, CancellationToken ct);

    /// <summary>GET /api/roles/menus/all -> all menus (flat) for the assignment tree.</summary>
    Task<IReadOnlyList<MenuItem>> GetAllMenusAsync(CancellationToken ct);

    // -------------------- Client (customer) administration --------------------
    Task<IReadOnlyList<ClientDto>> GetClientsAsync(CancellationToken ct);
    Task<ClientDto?> GetClientAsync(int clientId, CancellationToken ct);
    Task<ClientOperationResult> CreateClientAsync(ClientCreateRequest request, CancellationToken ct);
    Task<ClientOperationResult> UpdateClientAsync(ClientUpdateRequest request, CancellationToken ct);

    // -------------------- Location master administration --------------------
    Task<IReadOnlyList<LocationDto>> GetLocationsAsync(CancellationToken ct);
    Task<LocationDto?> GetLocationAsync(int locationId, CancellationToken ct);
    Task<LocationOperationResult> CreateLocationAsync(LocationCreateRequest request, CancellationToken ct);
    Task<LocationOperationResult> UpdateLocationAsync(LocationUpdateRequest request, CancellationToken ct);

    // -------------------- Equipment master --------------------
    /// <summary>All rows of one Equipment Master type (item, category, make, capacity, description, code).</summary>
    Task<IReadOnlyList<EquipmentMasterDto>> GetEquipmentMasterAsync(string type, CancellationToken ct);
    /// <summary>Creates (Id = 0) or updates (Id &gt; 0) an Equipment Master row.</summary>
    Task<EquipmentMasterOperationResult> SaveEquipmentMasterAsync(string type, EquipmentMasterSaveRequest request, CancellationToken ct);

    // -------------------- Site equipment --------------------
    Task<IReadOnlyList<SiteEquipmentDto>> GetSiteEquipmentAsync(int siteId, CancellationToken ct);
    Task<IReadOnlyList<SiteEquipmentSerialDto>> GetSiteEquipmentSerialsAsync(int siteEquipmentId, CancellationToken ct);
    /// <summary>Creates (Id = 0) or updates (Id &gt; 0) an equipment line and its serials.</summary>
    Task<SiteEquipmentOperationResult> SaveSiteEquipmentAsync(SiteEquipmentSaveRequest request, CancellationToken ct);
    Task<SiteEquipmentOperationResult> SetSiteEquipmentStatusAsync(int siteEquipmentId, SiteEquipmentStatusRequest request, CancellationToken ct);

    // -------------------- Site management --------------------
    /// <summary>Sites for the Site Management grid (max 500).</summary>
    Task<IReadOnlyList<SiteAdminDto>> SearchSiteListAsync(SiteSearchRequest request, CancellationToken ct);
    Task<SiteAdminDto?> GetSiteAsync(int siteId, CancellationToken ct);
    /// <summary>Countries, states and districts for the Basic Detail dropdowns.</summary>
    Task<SiteLookupsDto?> GetSiteLookupsAsync(CancellationToken ct);
    /// <summary>Creates (Id = 0) or updates (Id &gt; 0) a site's Basic Detail.</summary>
    Task<SiteOperationResult> SaveSiteAsync(SiteSaveRequest request, CancellationToken ct);

    // -------------------- Forgot password (self-service) --------------------
    /// <summary>Step 1: verify username + email + contact match an active user.</summary>
    Task<VerifyIdentityResult> VerifyIdentityAsync(VerifyIdentityRequest request, CancellationToken ct);
    /// <summary>Step 2: set the user's own new (validated) password.</summary>
    Task<ResetOwnPasswordResult> ResetOwnPasswordAsync(ResetOwnPasswordRequest request, CancellationToken ct);
}
