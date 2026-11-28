type DeviceTrack = { kind: string; readyState: string; enabled: boolean };

export function hasLiveExamDevices(tracks: readonly DeviceTrack[]) {
  return tracks.some(track => track.kind === "video" && track.readyState === "live" && track.enabled)
    && tracks.some(track => track.kind === "audio" && track.readyState === "live" && track.enabled);
}