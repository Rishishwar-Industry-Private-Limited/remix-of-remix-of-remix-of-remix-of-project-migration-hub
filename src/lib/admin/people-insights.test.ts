import { describe, expect, it } from "vitest";
import { countBy, investorScore, isInactive, mentorScore, workload } from "./people-insights";

describe("people insights", () => {
  it("investor with 5 bids, 3 closed and active scores 100", () => expect(investorScore(5, 3, true)).toBe(100));
  it("investor with 1 bid, none closed, inactive scores 10", () => expect(investorScore(1, 0, false)).toBe(10));
  it("mentor with all sessions done and 5-star rating scores 100", () => expect(mentorScore(4, 4, 5)).toBe(100));
  it("mentor with half done and no ratings scores 25", () => expect(mentorScore(2, 4, null)).toBe(25));
  it("no activity for 31 days is inactive", () => expect(isInactive("2026-01-01", new Date("2026-02-01"))).toBe(true));
  it("activity 10 days ago is active", () => expect(isInactive("2026-01-22", new Date("2026-02-01"))).toBe(false));
  it("counts each sector in a list", () => expect(countBy([{ s: ["Agri", "Ed"] }, { s: ["Agri"] }], (x) => x.s)[0]).toEqual({ label: "Agri", count: 2 }));
  it("workload counts RM and BDE separately", () => {
    const w = workload([{ person_id: "a", rm_user_id: "u1", bde_user_id: "u2" }, { person_id: "b", rm_user_id: "u1", bde_user_id: null }]);
    expect(w.get("u1")).toEqual({ rm: 2, bde: 0 });
    expect(w.get("u2")).toEqual({ rm: 0, bde: 1 });
  });
});
