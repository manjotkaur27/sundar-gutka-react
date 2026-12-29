/* eslint-env jest */

import React from "react";
import { render, waitFor } from "@testing-library/react-native";
import { setMockState } from "@common/test-utils/mocks/react-redux";
import fetchLRCData from "../../utils/fetchLRC";
import useAudioSyncScroll from "./index";

jest.mock("../../utils/fetchLRC", () => jest.fn());

const createWebViewRef = () => ({
  current: {
    postMessage: jest.fn(),
  },
});

const TestComponent = ({
  progress,
  isPlaying,
  lyricsUrl,
  webViewRef,
  onResult,
  isShown = undefined,
}) => {
  const result = useAudioSyncScroll(
    progress,
    isPlaying,
    webViewRef,
    lyricsUrl,
    null,
    null,
    isShown
  );

  React.useEffect(() => {
    if (onResult) {
      onResult(result);
    }
  }, [result, onResult]);

  return null;
};

describe("useAudioSyncScroll", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setMockState({
      isAudioSyncScroll: true,
      isParagraphMode: false,
    });
  });

  afterEach(() => {
    jest.clearAllTimers?.(); // no-op in some environments, safe to call
  });

  it("loads LRC data when lyricsUrl and audio sync scroll are enabled", async () => {
    fetchLRCData.mockResolvedValueOnce([]);

    const lyricsUrl = "https://example.com/audio.json";
    const webViewRef = createWebViewRef();

    const { unmount } = render(
      <TestComponent
        progress={{ position: 0 }}
        isPlaying={false}
        lyricsUrl={lyricsUrl}
        webViewRef={webViewRef}
      />
    );

    // Wait for effect -> fetch -> state update
    await waitFor(() => {
      expect(fetchLRCData).toHaveBeenCalledTimes(1);
    });

    expect(fetchLRCData).toHaveBeenCalledWith("https://example.com/audio.json");

    unmount();
  });

  it("does not load LRC data when lyricsUrl is missing or sync scroll is disabled", async () => {
    setMockState({
      isAudioSyncScroll: false,
      isParagraphMode: false,
    });

    const webViewRef = createWebViewRef();

    const { unmount } = render(
      <TestComponent
        progress={{ position: 0 }}
        isPlaying={false}
        lyricsUrl={null}
        webViewRef={webViewRef}
      />
    );

    // Give React a chance to run effects — this will pass immediately if never called
    await waitFor(() => {
      expect(fetchLRCData).not.toHaveBeenCalled();
    });

    unmount();
  });

  it("scrolls WebView to the correct sequence when progress enters a new range", async () => {
    const lrcData = [
      { start: 0, end: 5, sequence: 1 },
      { start: 5, end: 10, sequence: 2 },
    ];
    fetchLRCData.mockResolvedValueOnce(lrcData);

    const lyricsUrl = "https://example.com/audio.json";
    const webViewRef = createWebViewRef();
    const onResult = jest.fn();

    const { rerender, unmount } = render(
      <TestComponent
        progress={{ position: 0 }}
        isPlaying={false}
        lyricsUrl={lyricsUrl}
        webViewRef={webViewRef}
        onResult={onResult}
      />
    );

    // Wait for LRC data to be fetched
    await waitFor(() => {
      expect(fetchLRCData).toHaveBeenCalledTimes(1);
    });

    // Now simulate audio playing inside first timestamp range
    rerender(
      <TestComponent
        progress={{ position: 2 }}
        isPlaying
        lyricsUrl={lyricsUrl}
        webViewRef={webViewRef}
        onResult={onResult}
      />
    );

    // Wait until the scroll message is sent
    await waitFor(() => {
      const { calls } = webViewRef.current.postMessage.mock;
      const scrollCalls = calls.filter((call) => JSON.parse(call[0]).action === "scrollToSequence");
      expect(scrollCalls.length).toBe(1);
    });

    const { calls } = webViewRef.current.postMessage.mock;
    const scrollCalls = calls.filter((call) => JSON.parse(call[0]).action === "scrollToSequence");
    const message = JSON.parse(scrollCalls[0][0]);
    expect(message.action).toBe("scrollToSequence");
    expect(message.sequence).toBe(1);
    expect(message.behavior).toBe("auto");
    expect(message.isParagraphMode).toBe(false);

    // Hook result should indicate scrolling is enabled
    const lastResult = onResult.mock.calls[onResult.mock.calls.length - 1][0];
    expect(lastResult.isScrollingEnabled).toBe(true);
    expect(lastResult.currentSequence).toBe(1);

    unmount();
  });

  it("does not send scroll message for invalid sequence values", async () => {
    const lrcData = [{ start: 0, end: 5, sequence: 0 }]; // invalid sequence (less than 1)
    fetchLRCData.mockResolvedValueOnce(lrcData);

    const lyricsUrl = "https://example.com/audio.json";
    const webViewRef = createWebViewRef();

    const { rerender, unmount } = render(
      <TestComponent
        progress={{ position: 0 }}
        isPlaying={false}
        lyricsUrl={lyricsUrl}
        webViewRef={webViewRef}
      />
    );

    await waitFor(() => {
      expect(fetchLRCData).toHaveBeenCalledTimes(1);
    });

    rerender(
      <TestComponent
        progress={{ position: 2 }}
        isPlaying
        lyricsUrl={lyricsUrl}
        webViewRef={webViewRef}
      />
    );

    // Give the effect a chance to run
    await waitFor(() => {
      // still should not have sent any scroll message
      const { calls } = webViewRef.current.postMessage.mock;
      const scrollCalls = calls.filter((call) => {
        try {
          return JSON.parse(call[0]).action === "scrollToSequence";
        } catch (e) {
          return false;
        }
      });
      expect(scrollCalls.length).toBe(0);
    });

    unmount();
  });

  it("resets scrolling state when sync scroll is disabled or audio stops", async () => {
    const lrcData = [{ start: 0, end: 5, sequence: 1 }];
    fetchLRCData.mockResolvedValueOnce(lrcData);

    const lyricsUrl = "https://example.com/audio.json";
    const webViewRef = createWebViewRef();
    const onResult = jest.fn();

    const { rerender, unmount } = render(
      <TestComponent
        progress={{ position: 2 }}
        isPlaying
        lyricsUrl={lyricsUrl}
        webViewRef={webViewRef}
        onResult={onResult}
      />
    );

    await waitFor(() => {
      expect(fetchLRCData).toHaveBeenCalledTimes(1);
    });

    // Disable sync scroll
    setMockState({
      isAudioSyncScroll: false,
      isParagraphMode: false,
    });

    rerender(
      <TestComponent
        progress={{ position: 2 }}
        isPlaying={false}
        lyricsUrl={lyricsUrl}
        webViewRef={webViewRef}
        onResult={onResult}
      />
    );

    // Wait for hook to reflect updated Redux state / props
    await waitFor(() => {
      const lastResult = onResult.mock.calls[onResult.mock.calls.length - 1][0];
      expect(lastResult.isScrollingEnabled).toBe(false);
    });

    unmount();
  });

  describe("a pause and a hidden panel", () => {
    const sentAfter = (webViewRef, from) =>
      webViewRef.current.postMessage.mock.calls.slice(from).map(([raw]) => JSON.parse(raw));

    const renderLoaded = async (webViewRef) => {
      fetchLRCData.mockResolvedValueOnce([{ start: 0, end: 5, sequence: 1 }]);
      const utils = render(
        <TestComponent
          progress={{ position: 2 }}
          isPlaying
          lyricsUrl="https://example.com/audio.json"
          webViewRef={webViewRef}
        />
      );
      await waitFor(() => {
        expect(webViewRef.current.postMessage).toHaveBeenCalledWith(
          expect.stringContaining("scrollToSequence")
        );
      });
      return utils;
    };

    it("keeps the highlight when the audio pauses with the panel up", async () => {
      const webViewRef = createWebViewRef();
      const { rerender, unmount } = await renderLoaded(webViewRef);
      const from = webViewRef.current.postMessage.mock.calls.length;
      rerender(
        <TestComponent
          progress={{ position: 2 }}
          isPlaying={false}
          lyricsUrl="https://example.com/audio.json"
          webViewRef={webViewRef}
        />
      );
      const sent = sentAfter(webViewRef, from);
      expect(sent).toContainEqual({ freezeHighlight: true });
      expect(sent).not.toContainEqual({ resetHighlight: true });
      unmount();
    });

    // A pothi's player stays mounted when Read puts the panel away and the
    // audio plays on; the page is back to reading, so the highlight goes.
    it("clears the highlight when the panel is put away, the audio still playing", async () => {
      const webViewRef = createWebViewRef();
      const { rerender, unmount } = await renderLoaded(webViewRef);
      const from = webViewRef.current.postMessage.mock.calls.length;
      rerender(
        <TestComponent
          progress={{ position: 2 }}
          isPlaying={false}
          isShown={false}
          lyricsUrl="https://example.com/audio.json"
          webViewRef={webViewRef}
        />
      );
      const sent = sentAfter(webViewRef, from);
      expect(sent).toContainEqual({ resetHighlight: true });
      expect(sent).not.toContainEqual({ freezeHighlight: true });
      unmount();
    });
  });

  describe("a seek into another bani of a pothi", () => {
    const SeekComponent = ({ lyricsUrl, bani, seek, webViewRef }) => {
      // Paused, so only the seek scrolls the page.
      useAudioSyncScroll({ position: 0 }, false, webViewRef, lyricsUrl, seek, bani);
      return null;
    };
    const scrollsOf = (webViewRef) =>
      webViewRef.current.postMessage.mock.calls
        .map(([m]) => JSON.parse(m))
        .filter((m) => m.action === "scrollToSequence");

    it("waits for that bani's lines, then lands on the right one", async () => {
      // Bani 4's lines, then bani 6's, whose line 2 starts at 20 s.
      const resolvers = {};
      fetchLRCData.mockImplementation(
        (url) =>
          new Promise((resolve) => {
            resolvers[url] = resolve;
          })
      );
      const webViewRef = createWebViewRef();
      const { rerender, unmount } = render(
        <SeekComponent lyricsUrl="lrc-4" bani={4} seek={null} webViewRef={webViewRef} />
      );
      resolvers["lrc-4"]([{ start: 0, end: 100, sequence: 9 }]);
      await waitFor(() => expect(fetchLRCData).toHaveBeenCalledWith("lrc-4"));

      // The seek and the change of bani arrive together, while bani 4's lines
      // are still held.
      const seek = { ts: 1, position: 25, bani: 6 };
      rerender(<SeekComponent lyricsUrl="lrc-6" bani={6} seek={seek} webViewRef={webViewRef} />);
      expect(scrollsOf(webViewRef)).toEqual([]);

      resolvers["lrc-6"]([
        { start: 0, end: 20, sequence: 1 },
        { start: 20, end: 40, sequence: 2 },
      ]);
      await waitFor(() => expect(scrollsOf(webViewRef)).toHaveLength(1));
      expect(scrollsOf(webViewRef)[0]).toMatchObject({ sequence: 2, bani: 6 });
      unmount();
    });

    it("leaves a seek meant for another bani than the one on screen", async () => {
      fetchLRCData.mockResolvedValue([{ start: 0, end: 100, sequence: 3 }]);
      const webViewRef = createWebViewRef();
      const { unmount } = render(
        <SeekComponent
          lyricsUrl="lrc-4"
          bani={4}
          seek={{ ts: 1, position: 10, bani: 6 }}
          webViewRef={webViewRef}
        />
      );
      await waitFor(() => expect(fetchLRCData).toHaveBeenCalled());
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
      expect(scrollsOf(webViewRef)).toEqual([]);
      unmount();
    });
  });

  it("stays on a seek's line through the pause the seek causes", async () => {
    fetchLRCData.mockResolvedValueOnce([
      { start: 0, end: 5, sequence: 1 },
      { start: 5, end: 10, sequence: 2 },
      { start: 10, end: 15, sequence: 3 },
    ]);
    const webViewRef = createWebViewRef();
    const Player = ({ position, isPlaying, seek }) => {
      useAudioSyncScroll({ position }, isPlaying, webViewRef, "lrc", seek);
      return null;
    };
    const sequences = () =>
      webViewRef.current.postMessage.mock.calls
        .map(([m]) => JSON.parse(m))
        .filter((m) => m.action === "scrollToSequence")
        .map((m) => m.sequence);

    const { rerender, unmount } = render(<Player position={2} isPlaying seek={null} />);
    await waitFor(() => expect(sequences()).toEqual([1]));

    // +10 s: the page jumps to line 3, and the player stops while it seeks.
    const seek = { ts: 1, position: 12 };
    rerender(<Player position={2} isPlaying seek={seek} />);
    expect(sequences()).toEqual([1, 3]);
    rerender(<Player position={2} isPlaying={false} seek={seek} />);

    // Playing again, the first tick still carries the old position.
    rerender(<Player position={2} isPlaying seek={seek} />);
    rerender(<Player position={12} isPlaying seek={seek} />);
    expect(sequences().slice(2)).not.toContain(1);
    expect(sequences()[sequences().length - 1]).toBe(3);
    unmount();
  });
});
