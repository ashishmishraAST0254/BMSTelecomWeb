using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TelecomWebCore.Models;
using TelecomWebCore.Services.DataService;

namespace TelecomWebCore.Controllers;

/// <summary>
/// Master data management screens. Routes map 1:1 to the "Master Management" menu tree:
///   /Master/SiteManagement, /Master/CustomerManagement, /Master/UserManagement,
///   /Master/OrganizationManagement, /Master/UserMaster, /Master/RoleMaster.
/// UserMaster hosts the user-registration form (create a user with an auto-generated
/// password). The remaining screens are placeholders until their features are built.
/// </summary>
[Authorize]
public sealed class MasterController : Controller
{
    private readonly IDataServiceClient _dataService;

    public MasterController(IDataServiceClient dataService) => _dataService = dataService;

    // ---------------- User Master (user administration) ----------------

    /// <summary>GET /Master/UserMaster -> the user admin list screen (data loaded via JSON).</summary>
    [HttpGet]
    public IActionResult UserMaster()
    {
        ViewData["Title"] = "User Master";
        return View();
    }

    /// <summary>GET /Master/Users -> JSON list of all users.</summary>
    [HttpGet]
    public async Task<IActionResult> Users(CancellationToken ct)
        => Json(await _dataService.GetUsersAsync(ct));

    /// <summary>POST /Master/CreateUser -> register a user with an auto-generated password.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateUser([FromBody] CreateUserInput input, CancellationToken ct)
    {
        if (input is null || string.IsNullOrWhiteSpace(input.Username) || string.IsNullOrWhiteSpace(input.DisplayName))
            return Json(new { success = false, message = "Username and display name are required." });

        var result = await _dataService.RegisterUserAsync(new RegisterUserInput
        {
            Username = input.Username.Trim(),
            DisplayName = input.DisplayName.Trim(),
            Email = input.Email,
            CountryCode = input.CountryCode,
            ContactNo = input.ContactNo
        }, ct);
        return Json(new { success = result.Success, message = result.Message, generatedPassword = result.GeneratedPassword });
    }

    /// <summary>POST /Master/UpdateUser -> update a user.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateUser([FromBody] UserUpdateRequest input, CancellationToken ct)
    {
        var result = await _dataService.UpdateUserAsync(input, ct);
        return Json(new { success = result.Success, message = result.Message });
    }

    /// <summary>POST /Master/ResetPassword -> generate a new password for a user.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> ResetPassword([FromBody] IdInput input, CancellationToken ct)
    {
        var result = await _dataService.ResetPasswordAsync(input?.Id ?? 0, ct);
        return Json(new { success = result.Success, message = result.Message, generatedPassword = result.GeneratedPassword });
    }

    /// <summary>GET /Master/UserRoles?userId= -> role ids assigned to a user.</summary>
    [HttpGet]
    public async Task<IActionResult> UserRoles(long userId, CancellationToken ct)
        => Json(await _dataService.GetUserRoleIdsAsync(userId, ct));

    /// <summary>GET /Master/UserClients?userId= -> client ids assigned to a user.</summary>
    [HttpGet]
    public async Task<IActionResult> UserClients(long userId, CancellationToken ct)
        => Json(await _dataService.GetUserClientIdsAsync(userId, ct));

    /// <summary>POST /Master/SaveUserAccess -> set a user's roles and clients.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SaveUserAccess([FromBody] SetUserAccessInput input, CancellationToken ct)
    {
        var result = await _dataService.SetUserAccessAsync(
            input?.UserId ?? 0, input?.RoleIds ?? new List<int>(), input?.ClientIds ?? new List<int>(), ct);
        return Json(new { success = result.Success, message = result.Message });
    }

    /// <summary>GET /Master/RolesLookup -> roles for the Assign Access modal.</summary>
    [HttpGet]
    public async Task<IActionResult> RolesLookup(CancellationToken ct)
        => Json(await _dataService.GetRolesAsync(ct));

    /// <summary>GET /Master/ClientsLookup -> clients for the Assign Access modal.</summary>
    [HttpGet]
    public async Task<IActionResult> ClientsLookup(CancellationToken ct)
        => Json(await _dataService.GetClientsAsync(ct));

    // ---------------- Role Master ----------------

    /// <summary>GET /Master/RoleMaster -> the role admin list screen.</summary>
    [HttpGet]
    public IActionResult RoleMaster()
    {
        ViewData["Title"] = "Role Master";
        return View();
    }

    /// <summary>GET /Master/Roles -> JSON list of all roles.</summary>
    [HttpGet]
    public async Task<IActionResult> Roles(CancellationToken ct)
        => Json(await _dataService.GetRolesAsync(ct));

    /// <summary>POST /Master/CreateRole -> create a role.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateRole([FromBody] RoleCreateRequest input, CancellationToken ct)
    {
        var result = await _dataService.CreateRoleAsync(input, ct);
        return Json(new { success = result.Success, message = result.Message, roleId = result.RoleId });
    }

    /// <summary>POST /Master/UpdateRole -> update a role.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateRole([FromBody] RoleUpdateRequest input, CancellationToken ct)
    {
        var result = await _dataService.UpdateRoleAsync(input, ct);
        return Json(new { success = result.Success, message = result.Message });
    }

    /// <summary>GET /Master/RoleMenus?roleId= -> menu ids assigned to a role.</summary>
    [HttpGet]
    public async Task<IActionResult> RoleMenus(int roleId, CancellationToken ct)
        => Json(await _dataService.GetRoleMenuIdsAsync(roleId, ct));

    /// <summary>POST /Master/SaveRoleMenus -> set the menus of a role.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SaveRoleMenus([FromBody] AssignMenusInput input, CancellationToken ct)
    {
        var result = await _dataService.AssignMenusAsync(input?.RoleId ?? 0, input?.MenuIds ?? new List<int>(), ct);
        return Json(new { success = result.Success, message = result.Message });
    }

    /// <summary>GET /Master/AllMenus -> the full menu tree (for menu assignment).</summary>
    [HttpGet]
    public async Task<IActionResult> AllMenus(CancellationToken ct)
        => Json(await _dataService.GetAllMenusAsync(ct));

    // ---------------- Site Management ----------------

    /// <summary>
    /// GET /Master/SiteManagement -> site search + list. Edit (or New Site) opens the
    /// Basic Detail and Site Equipment tabs on the same page. Data is loaded via JSON.
    /// </summary>
    [HttpGet]
    public IActionResult SiteManagement()
    {
        ViewData["Title"] = "Site Management";
        return View();
    }

    /// <summary>GET /Master/SiteList?siteId=&amp;term=&amp;clientId=&amp;locationId=&amp;activeOnly= -> JSON list of sites.</summary>
    [HttpGet]
    public async Task<IActionResult> SiteList([FromQuery] SiteSearchRequest input, CancellationToken ct)
        => Json(await _dataService.SearchSiteListAsync(input ?? new SiteSearchRequest(), ct));

    /// <summary>GET /Master/SiteDetail?id=5 -> JSON of one site (404 when not found).</summary>
    [HttpGet]
    public async Task<IActionResult> SiteDetail(int id, CancellationToken ct)
    {
        if (id <= 0) return BadRequest();
        var site = await _dataService.GetSiteAsync(id, ct);
        return site is null ? NotFound() : Json(site);
    }

    /// <summary>GET /Master/SiteLookups -> JSON countries, states and districts.</summary>
    [HttpGet]
    public async Task<IActionResult> SiteLookups(CancellationToken ct)
        => Json(await _dataService.GetSiteLookupsAsync(ct) ?? new SiteLookupsDto());

    /// <summary>POST /Master/SaveSite -> create (id 0) or update a site's Basic Detail.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SaveSite([FromBody] SiteSaveRequest input, CancellationToken ct)
    {
        if (input is null) return Json(new { success = false, message = "Invalid request." });
        input.UserId = CurrentUserId();
        var result = await _dataService.SaveSiteAsync(input, ct);
        return Json(new { success = result.Success, message = result.Message, id = result.Id });
    }

    // ---------------- Customer Management (Client Master) ----------------

    /// <summary>GET /Master/CustomerManagement -> the client admin list screen.</summary>
    [HttpGet]
    public IActionResult CustomerManagement()
    {
        ViewData["Title"] = "Customer Management";
        return View();
    }

    /// <summary>GET /Master/Clients -> JSON list of all clients.</summary>
    [HttpGet]
    public async Task<IActionResult> Clients(CancellationToken ct)
        => Json(await _dataService.GetClientsAsync(ct));

    /// <summary>POST /Master/CreateClient -> create a client.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateClient([FromBody] ClientCreateRequest input, CancellationToken ct)
    {
        var result = await _dataService.CreateClientAsync(input, ct);
        return Json(new { success = result.Success, message = result.Message, clientId = result.ClientId });
    }

    /// <summary>POST /Master/UpdateClient -> update a client.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateClient([FromBody] ClientUpdateRequest input, CancellationToken ct)
    {
        var result = await _dataService.UpdateClientAsync(input, ct);
        return Json(new { success = result.Success, message = result.Message });
    }

    // ---------------- Organization Management (Location Master) ----------------

    /// <summary>
    /// GET /Master/OrganizationManagement -> the Location Master list screen. The
    /// "Location Master" menu item (tblMenu) points here; data is loaded via JSON.
    /// </summary>
    [HttpGet]
    public IActionResult OrganizationManagement()
    {
        ViewData["Title"] = "Location Master";
        return View();
    }

    /// <summary>GET /Master/Locations -> JSON list of all locations.</summary>
    [HttpGet]
    public async Task<IActionResult> Locations(CancellationToken ct)
        => Json(await _dataService.GetLocationsAsync(ct));

    /// <summary>POST /Master/CreateLocation -> create a location.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> CreateLocation([FromBody] LocationCreateRequest input, CancellationToken ct)
    {
        var result = await _dataService.CreateLocationAsync(input, ct);
        return Json(new { success = result.Success, message = result.Message, locationId = result.LocationId });
    }

    /// <summary>POST /Master/UpdateLocation -> update a location.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> UpdateLocation([FromBody] LocationUpdateRequest input, CancellationToken ct)
    {
        var result = await _dataService.UpdateLocationAsync(input, ct);
        return Json(new { success = result.Success, message = result.Message });
    }

    // ---------------- Equipment Master ----------------

    /// <summary>
    /// GET /Master/EquipmentMaster -> one screen with six tabs (Item, Category, Make,
    /// Capacity, Description, Code). Data is loaded via JSON.
    /// </summary>
    [HttpGet]
    public IActionResult EquipmentMaster()
    {
        ViewData["Title"] = "Equipment Master";
        return View();
    }

    /// <summary>GET /Master/EquipmentList?type=make -> JSON list of one Equipment Master type.</summary>
    [HttpGet]
    public async Task<IActionResult> EquipmentList(string type, CancellationToken ct)
    {
        if (EquipmentMasterTypes.Normalize(type) is null) return BadRequest();
        return Json(await _dataService.GetEquipmentMasterAsync(type, ct));
    }

    /// <summary>POST /Master/SaveEquipment?type=make -> create (id 0) or update an Equipment Master row.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SaveEquipment(string type, [FromBody] EquipmentMasterSaveRequest input, CancellationToken ct)
    {
        if (input is null) return Json(new { success = false, message = "Invalid request." });
        var result = await _dataService.SaveEquipmentMasterAsync(type, input, ct);
        return Json(new { success = result.Success, message = result.Message, id = result.Id });
    }

    // ---------------- Site Equipment ----------------

    /// <summary>
    /// GET /Master/SiteEquipment -> equipment installed at a site (shared site search panel on
    /// top, equipment lines below, one serial number per unit). Data is loaded via JSON.
    /// </summary>
    [HttpGet]
    public IActionResult SiteEquipment()
    {
        ViewData["Title"] = "Site Equipment";
        return View();
    }

    /// <summary>GET /Master/SiteEquipmentList?siteId=5 -> JSON list of a site's equipment lines.</summary>
    [HttpGet]
    public async Task<IActionResult> SiteEquipmentList(int siteId, CancellationToken ct)
    {
        if (siteId <= 0) return BadRequest();
        return Json(await _dataService.GetSiteEquipmentAsync(siteId, ct));
    }

    /// <summary>GET /Master/SiteEquipmentSerials?id=12 -> JSON serial numbers of one line.</summary>
    [HttpGet]
    public async Task<IActionResult> SiteEquipmentSerials(int id, CancellationToken ct)
    {
        if (id <= 0) return BadRequest();
        return Json(await _dataService.GetSiteEquipmentSerialsAsync(id, ct));
    }

    /// <summary>POST /Master/SaveSiteEquipment -> create (id 0) or update a line with its serials.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SaveSiteEquipment([FromBody] SiteEquipmentSaveRequest input, CancellationToken ct)
    {
        if (input is null) return Json(new { success = false, message = "Invalid request." });
        input.UserId = CurrentUserId();
        var result = await _dataService.SaveSiteEquipmentAsync(input, ct);
        return Json(new { success = result.Success, message = result.Message, id = result.Id, warning = result.Warning });
    }

    /// <summary>POST /Master/SetSiteEquipmentStatus -> remove a line from the site or restore it.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> SetSiteEquipmentStatus([FromBody] SiteEquipmentStatusInput input, CancellationToken ct)
    {
        if (input is null || input.Id <= 0) return Json(new { success = false, message = "Invalid request." });
        var result = await _dataService.SetSiteEquipmentStatusAsync(
            input.Id, new SiteEquipmentStatusRequest { IsActive = input.IsActive, UserId = CurrentUserId() }, ct);
        return Json(new { success = result.Success, message = result.Message });
    }

    /// <summary>Signed-in user's id (NameIdentifier claim set at login), or null.</summary>
    private long? CurrentUserId()
        => long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    /// <summary>Body of SetSiteEquipmentStatus.</summary>
    public sealed class SiteEquipmentStatusInput
    {
        public int Id { get; set; }
        public bool IsActive { get; set; }
    }

    // ---------------- User Management (parent landing) ----------------

    /// <summary>
    /// GET /Master/UserManagement -> landing for the User Management group. In the sidebar
    /// this node is a collapsible parent (User Master / Role Master); hitting it directly
    /// sends the admin to the User Master screen.
    /// </summary>
    [HttpGet]
    public IActionResult UserManagement() => RedirectToAction(nameof(UserMaster));
}
