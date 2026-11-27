import { describe, expect, it } from "vitest";
import oneAdminSql from "../../../database/update-2026-11-25-one-admin-approvals.sql?raw";

describe("Change approvals single-admin rule", () => {
  it("keeps one-admin SQL update aligned so the proposing admin can approve and revoke without another role", () => {
    expect(oneAdminSql).toMatch(/DROP CONSTRAINT IF EXISTS critical_changes_check/i);
    expect(oneAdminSql).toMatch(/has_role\(auth\.uid\(\),\s*'admin'\)/i);
    expect(oneAdminSql).not.toMatch(/decided_by\s*<>\s*requested_by/i);
    expect(oneAdminSql).not.toMatch(/c\.requested_by\s*=\s*auth\.uid\(\)/i);
  });
});