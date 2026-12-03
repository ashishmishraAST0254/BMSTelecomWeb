using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TelecomWebCore.Services.DataService;

namespace TelecomWebCore.Controllers;

/// <summary>
/// Digital Twins dashboard. Requires an authenticated session.
/// The Battery Digital Twin view renders client-side from JSON proxied via
/// <see cref="GetBatteryDigitalTwin"/>.
/// </summary>
[Authorize]
public sealed class DashboardController : Controller
{
    private readonly IDataServiceClient _dataService;

    public DashboardController(IDataServiceClient dataService) => _dataService = dataService;

    [HttpGet]
    public IActionResult BatteryDigitalTwin() => View();

    /// <summary>
    /// GET /Dashboard/GetBatteryDigitalTwin -> proxies the Battery Digital Twin dashboard
    /// JSON from TelecomDataService to the browser (the client-side script fetches this).
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetBatteryDigitalTwin(string? siteId, CancellationToken ct)
    {
        var json = await _dataService.GetBatteryDigitalTwinAsync(siteId, ct);
        if (string.IsNullOrWhiteSpace(json))
            return Json(new { error = "Battery Digital Twin data is unavailable." });

        // The payload is already JSON from the microservice; return it unchanged.
        return Content(json, "application/json");
    }

    /// <summary>
    /// GET /Dashboard/GetLocations -> location options (id/name) for the Battery Digital
    /// Twin right-side filter's Location dropdown. Reuses the microservice Location master
    /// via the typed client. Returns an empty array when the service is unavailable so the
    /// dropdown degrades gracefully.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetLocations(CancellationToken ct)
    {
        var locations = await _dataService.GetLocationsAsync(ct);
        // Project to the minimal shape the dropdown needs (id/name).
        var items = locations
            .Where(l => l.IsActive)
            .Select(l => new { id = l.Id, name = l.Name });
        return Json(items);
    }

    /// <summary>
    /// GET /Dashboard/SearchSites?term=... -> site typeahead matches proxied from
    /// TelecomDataService (tblSite via usp_SearchSites). Each item carries the backend
    /// site Id plus its Site ID (CustomerSiteId) and Site Name. Returns [] on failure.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> SearchSites(string? term, CancellationToken ct)
    {
        var json = await _dataService.SearchSitesAsync(term, ct);
        if (string.IsNullOrWhiteSpace(json))
            return Content("[]", "application/json");

        return Content(json, "application/json");
    }
}
