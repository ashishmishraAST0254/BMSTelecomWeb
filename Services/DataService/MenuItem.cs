namespace TelecomWebCore.Services.DataService;

/// <summary>
/// A navigation menu item returned by TelecomDataService (GET /api/user/{userId}/menu).
/// Mirrors the microservice's MenuItem JSON (camelCase). Children form the sub-menu tree.
/// </summary>
public sealed class MenuItem
{
    public int Id { get; set; }
    public string Title { get; set; } = "";
    public string Path { get; set; } = "#";
    public string? Icon { get; set; }
    public int? ParentId { get; set; }
    public int SortOrder { get; set; }
    public List<MenuItem> Children { get; set; } = new();
}
