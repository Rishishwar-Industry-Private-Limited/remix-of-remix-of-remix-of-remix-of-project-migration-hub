import { describe, expect, it } from "vitest";
import { aiInputKind, normalizeLabels } from "./ai-files";

describe("file AI rules", () => {
  it("sends pictures up to 10 MB and PDFs up to 15 MB, otherwise only the name", () => {
    expect(aiInputKind("image/png", 10 * 1024 * 1024)).toBe("image");
    expect(aiInputKind("image/png", 10 * 1024 * 1024 + 1)).toBe("name-only");
    expect(aiInputKind("application/pdf", 15 * 1024 * 1024)).toBe("pdf");
    expect(aiInputKind("video/mp4", 1000)).toBe("name-only");
  });
  it("cleans labels and keeps at most 8", () => {
    expect(normalizeLabels([" #Pitch ", "pitch", "Seed  Round", ...Array.from({ length: 10 }, (_, i) => `l${i}`)]))
      .toEqual(["pitch", "seed round", "l0", "l1", "l2", "l3", "l4", "l5"]);
  });
});
