import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PORTED_PATHS } from "./ported-paths";
import { PUBLIC_PATHS } from "./session-gate";

// Every page and route handler of the app as its path pattern, route groups left out.
const routes = readdirSync(fileURLToPath(new URL("../app", import.meta.url)), { recursive: true, encoding: "utf8" })
  .filter((file) => /(^|\/)(page|route)\.tsx?$/.test(file))
  .map((file) => `/${file.replace(/(^|\/)(page|route)\.tsx?$/, "")}`.replace(/\/\([^)]*\)/g, "") || "/");

// The proxy sees a path with ".rsc" cut off, the router does not. So for an open path /a/b, a route /a/[param] would
// take "/a/b.rsc", which the proxy let through as /a/b.
describe("the paths that members or signed out visitors reach", () => {
  it.each([...new Set([...PUBLIC_PATHS, ...PORTED_PATHS])])("%s has no [param] route beside it", (path) => {
    const beside = `${path.slice(0, path.lastIndexOf("/"))}/[`;
    expect(routes.filter((route) => route.startsWith(beside) && route.lastIndexOf("/") === beside.length - 2)).toEqual(
      [],
    );
  });

  it("finds the app's routes", () => {
    expect(routes).toEqual(expect.arrayContaining(["/login", "/settings", "/api/settings/[key]", "/"]));
  });
});
