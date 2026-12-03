using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace TelecomWebCore.Controllers;

/// <summary>
/// Legacy user-administration routes. User registration moved to
/// <see cref="MasterController.UserMaster"/> (menu: Master &gt; User Management &gt; User
/// Master, path /Master/UserMaster). These actions redirect there so old links keep working.
/// </summary>
[Authorize]
public sealed class UserController : Controller
{
    /// <summary>GET /User/Register -> permanent move to /Master/UserMaster.</summary>
    [HttpGet]
    public IActionResult Register() => RedirectToActionPermanent("UserMaster", "Master");
}
