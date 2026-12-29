import { sessionStorage } from "./browser-storage.ts";
import { tracks } from "./circuits.ts";
const params = new URLSearchParams(location.search);
if (
  location.pathname.includes("/tanks") ||
  params.has("classic") ||
  location.hash ||
  (!params.has("room") &&
    !params.has("new") &&
    (sessionStorage.getItem("resume" + location.pathname) ||
      sessionStorage.getItem(location.pathname + "match")))
) {
  void import("./client.ts");
} else {
  document.body.innerHTML =
    `<main style="padding:2rem;color:white">Loading Amsterdam… <a href="?classic" style="color:cyan" title="${tracks.join(' · ')}">Classic modes</a></main>`;
  void import("./amsterdam.ts").catch(() => {
    document.body.innerHTML =
      '<main style="padding:2rem;color:white">Amsterdam could not load. <a href="" style="color:cyan">Retry</a> · <a href="?classic" style="color:cyan">Classic modes</a></main>';
  });
}
