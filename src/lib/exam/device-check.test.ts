import { describe, expect, it } from "vitest";
import { hasLiveExamDevices } from "./device-check";

const camera = { kind: "video", readyState: "live", enabled: true };
const microphone = { kind: "audio", readyState: "live", enabled: true };

describe("pre-exam device access", () => {
  it("requires both a live camera and microphone before starting", () => {
    expect(hasLiveExamDevices([camera, microphone])).toBe(true);
    expect(hasLiveExamDevices([])).toBe(false);
    expect(hasLiveExamDevices([camera])).toBe(false);
    expect(hasLiveExamDevices([microphone])).toBe(false);
  });
  it("rejects a disconnected or disabled camera", () => {
    expect(hasLiveExamDevices([{ ...camera, readyState: "ended" }, microphone])).toBe(false);
    expect(hasLiveExamDevices([{ ...camera, enabled: false }, microphone])).toBe(false);
  });
  it("rejects a disconnected or disabled microphone", () => {
    expect(hasLiveExamDevices([camera, { ...microphone, readyState: "ended" }])).toBe(false);
    expect(hasLiveExamDevices([camera, { ...microphone, enabled: false }])).toBe(false);
  });
});