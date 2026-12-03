/*
 * RawFeedLog.js - "Live Site Operations > Raw Feed Log".
 * Same screen and behaviour as Site Operational Data (shared ~/js/shared/site-data-grid.js);
 * this file only says which endpoint and names to use.
 */
window.SiteDataGrid.init({
    jsonUrl: "LiveSiteOperations/RawFeedLogJson",
    caption: "Raw Feed Log",
    fileBase: "RawFeedLog",
    sheetName: "Raw Feed Log",
    wrapColumns: ["Message"]   // long raw message: show it in full (wide, wrapped) instead of cutting it
});
