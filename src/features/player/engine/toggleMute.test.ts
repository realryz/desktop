import { beforeEach, describe, expect, it } from "vitest";
import { usePlayerStore } from "../store/playerStore";
import { playerEngine } from "./playerEngine";

const volume = () => usePlayerStore.getState().volume;

describe("toggleMute", () => {
  beforeEach(() => playerEngine.setVolume(1));

  it("restores the volume it muted", () => {
    playerEngine.setVolume(0.2);
    playerEngine.toggleMute();
    expect(volume()).toBe(0);
    playerEngine.toggleMute();
    expect(volume()).toBe(0.2);
  });

  it("restores the last volume when the slider went to zero", () => {
    playerEngine.setVolume(0.2);
    playerEngine.setVolume(0);
    playerEngine.toggleMute();
    expect(volume()).toBe(0.2);
  });

  it("restores a volume that was loaded from the store", () => {
    usePlayerStore.setState({ volume: 0.3 });
    playerEngine.toggleMute();
    playerEngine.toggleMute();
    expect(volume()).toBe(0.3);
  });
});
