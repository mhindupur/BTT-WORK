/* Runtime config — served as /config.js from fleet-web/dist (not baked into the JS bundle).
 * Edit this file on the server under dist/ if you need to override, then hard-refresh.
 */
(function () {
  var host = (typeof location !== "undefined" && location.hostname) || "";
  var apiOrigin = "";

  // Split DNS: web host → API host
  if (host === "nuclick.bttcabs.com") {
    apiOrigin = "https://apinuclick.bttcabs.com";
  }

  // Optional manual override (uncomment / set on the server):
  // apiOrigin = "https://apinuclick.bttcabs.com";

  window.__NUCLICK_CONFIG__ = { apiOrigin: apiOrigin };
})();
