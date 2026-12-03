/*
 * SiteOperationalData.js - "Live Site Operations > Site Operational Data".
 * All behaviour (site filter, time period, Search, Export, grid) lives in the shared
 * ~/js/shared/site-data-grid.js; this file only says which endpoint and names to use.
 */
window.SiteDataGrid.init({
    jsonUrl: "LiveSiteOperations/SiteOperationalDataJson",
    caption: "Site Operational Data",
    fileBase: "SiteOperationalData",
    sheetName: "Site Operational Data"
});
