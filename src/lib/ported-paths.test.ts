import { describe, expect, it } from "vitest";
import { isDeniedForMember } from "./ported-paths";

describe("isDeniedForMember", () => {
  it("member gets 404 on an unported group", () => {
    for (const path of ["/api/activities", "/api/backup", "/api/activities/1/insight", "/api/settings/ai.model"]) {
      expect(isDeniedForMember(path), path).toBe(true);
    }
  });

  it("lets a ported path through, but nothing that only starts with it", () => {
    for (const path of ["/api/version", "/api/login", "/api/logout", "/api/me"]) {
      expect(isDeniedForMember(path), path).toBe(false);
    }
    expect(isDeniedForMember("/api/version/x")).toBe(true);
    expect(isDeniedForMember("/api/versions")).toBe(true);
  });

  // A production build serves the decoded form of a path too, so the raw text is not enough to decide.
  it("denies an api path in disguise", () => {
    for (const path of ["/%61pi/backup", "/api%2Fbackup", "/API/backup", "/api/%76ersion", "/%E0%A4%A"]) {
      expect(isDeniedForMember(path), path).toBe(true);
    }
  });

  it("leaves pages alone", () => {
    for (const path of ["/", "/settings", "/apis", "/activities/1"]) {
      expect(isDeniedForMember(path), path).toBe(false);
    }
  });
});
