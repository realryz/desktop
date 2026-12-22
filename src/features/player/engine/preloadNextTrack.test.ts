import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Track } from "@/shared/types";
import { usePlayerStore } from "../store/playerStore";
import { playerEngine } from "./playerEngine";
import { playerRuntime } from "./playerRuntime";

const track = (id: string): Track => ({
  id,
  title: id,
  artists: "",
  coverUrl: "",
  durationMs: 1000,
  playCount: 0,
});

vi.mock("./playerRuntime", () => ({
  playerRuntime: { preloadTrack: vi.fn() },
}));

vi.mock("@/features/artist/lib/artistAvatar", () => ({
  preloadArtistAvatars: vi.fn(),
}));

const preloaded = () => vi.mocked(playerRuntime!.preloadTrack).mock.lastCall;

const startQueue = (...ids: string[]) => {
  const queue = ids.map(track);
  usePlayerStore.setState({ currentTrack: null, queue: [], currentIndex: -1 });
  usePlayerStore.setState({ currentTrack: queue[0], queue, currentIndex: 0 });
  vi.mocked(playerRuntime!.preloadTrack).mockClear();
};

describe("preloading after a queue change", () => {
  beforeEach(() => usePlayerStore.setState({ shuffle: false, repeat: "off" }));

  it("preloads the track picked with play next", () => {
    startQueue("a", "b");
    playerEngine.playNext(track("x"));
    expect(preloaded()).toEqual([track("x")]);
  });

  it("preloads the track dragged to the next place", () => {
    startQueue("a", "b", "c");
    playerEngine.reorderQueue(2, 1);
    expect(preloaded()).toEqual([track("c")]);
  });

  it("preloads a track added behind the last one", () => {
    startQueue("a");
    playerEngine.addToQueue(track("x"));
    expect(preloaded()).toEqual([track("x")]);
  });
});
