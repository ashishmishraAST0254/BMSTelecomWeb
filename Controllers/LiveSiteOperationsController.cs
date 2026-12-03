using System.Globalization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TelecomWebCore.Services.DataService;

namespace TelecomWebCore.Controllers;

/// <summary>
/// "Live Site Operations" menu group (tblMenu id 10) and its child screens.
/// Routes map 1:1 to the menu tree:
///   /LiveSiteOperations/SiteOperationalData       (menu id 11, the page)
///   /LiveSiteOperations/SiteOperationalDataJson   (grid data, proxied from TelecomDataService)
///   /LiveSiteOperations/RawFeedLog                (menu id 12, the page)
///   /LiveSiteOperations/RawFeedLogJson            (grid data, proxied from TelecomDataService)
/// The group node has no page of its own, so hitting it lands on the first child.
/// </summary>
[Authorize]
public sealed class LiveSiteOperationsController : Controller
{
    private const string DateFormat = "yyyy-MM-dd";

    private readonly IDataServiceClient _dataService;

    public LiveSiteOperationsController(IDataServiceClient dataService) => _dataService = dataService;

    /// <summary>GET /LiveSiteOperations -> land on the first child (mirrors Master/UserManagement).</summary>
    [HttpGet]
    public IActionResult Index() => RedirectToAction(nameof(SiteOperationalData));

    /// <summary>GET /LiveSiteOperations/SiteOperationalData -> the grid screen (data loaded via JSON).</summary>
    [HttpGet]
    public IActionResult SiteOperationalData()
    {
        ViewData["Title"] = "Site Operational Data";
        return View();
    }

    /// <summary>GET /LiveSiteOperations/RawFeedLog -> the grid screen (data loaded via JSON).</summary>
    [HttpGet]
    public IActionResult RawFeedLog()
    {
        ViewData["Title"] = "Raw Feed Log";
        return View();
    }

    /// <summary>
    /// GET /LiveSiteOperations/SiteOperationalDataJson?siteId=&amp;fromDate=&amp;toDate= -> proxies the
    /// dynamic rows JSON from TelecomDataService (array of objects keyed by the SP's column
    /// names; the SP runs for one site and an inclusive date range). <c>siteId</c> must be the
    /// numeric backend site Id (tblSite.Id); dates are yyyy-MM-dd and default to today.
    /// Returns 400 with a message for an invalid site/date, and [] when the service is
    /// unavailable so the grid degrades gracefully.
    /// </summary>
    [HttpGet]
    public Task<IActionResult> SiteOperationalDataJson(
        string? siteId, string? fromDate, string? toDate, CancellationToken ct)
        => SiteDataJsonAsync(siteId, fromDate, toDate,
            (id, from, to) => _dataService.GetSiteOperationalDataAsync(id, from, to, ct));

    /// <summary>GET /LiveSiteOperations/RawFeedLogJson?siteId=&amp;fromDate=&amp;toDate= (same contract as above).</summary>
    [HttpGet]
    public Task<IActionResult> RawFeedLogJson(
        string? siteId, string? fromDate, string? toDate, CancellationToken ct)
        => SiteDataJsonAsync(siteId, fromDate, toDate,
            (id, from, to) => _dataService.GetRawFeedLogAsync(id, from, to, ct));

    /// <summary>Validates the site id + date range, then proxies the JSON from the data service.</summary>
    private async Task<IActionResult> SiteDataJsonAsync(
        string? siteId, string? fromDate, string? toDate, Func<int, DateTime, DateTime, Task<string>> load)
    {
        if (!int.TryParse(siteId, NumberStyles.None, CultureInfo.InvariantCulture, out var id) || id <= 0)
            return BadRequest(new { message = "Please select a site from the Site ID / Site Name suggestions." });

        if (!TryParseDate(fromDate, out var from) || !TryParseDate(toDate, out var to))
            return BadRequest(new { message = "Invalid date. Use the format yyyy-MM-dd." });

        if (from > to)
            return BadRequest(new { message = "From date must not be after To date." });

        var json = await load(id, from, to);
        if (string.IsNullOrWhiteSpace(json))
            return Content("[]", "application/json");

        return Content(json, "application/json");
    }

    /// <summary>Parses yyyy-MM-dd; a blank value means "today" (the page's default period).</summary>
    private static bool TryParseDate(string? value, out DateTime date)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            date = DateTime.Today;
            return true;
        }
        return DateTime.TryParseExact(value.Trim(), DateFormat, CultureInfo.InvariantCulture,
            DateTimeStyles.None, out date);
    }
}
