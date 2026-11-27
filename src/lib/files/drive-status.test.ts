import { describe, expect, it } from "vitest";
import { canRetryCopy, driveStatusInfo } from "./drive-status";

describe("drive copy status", () => {
  it("shows the three states the user asked for", () => {
    expect(driveStatusInfo("waiting").label).toBe("Waiting to copy");
    expect(driveStatusInfo("copied").label).toBe("Copied to Google Drive");
    expect(driveStatusInfo("too_large").label).toBe("Too large to copy (over 45 MB)");
  });
  it("treats a file not yet listed as waiting", () => {
    expect(driveStatusInfo(undefined).state).toBe("waiting");
  });
  it("only lets failed copies be retried", () => {
    expect(canRetryCopy("failed")).toBe(true);
    expect(canRetryCopy("too_large")).toBe(false);
    expect(canRetryCopy("copied")).toBe(false);
  });
});
