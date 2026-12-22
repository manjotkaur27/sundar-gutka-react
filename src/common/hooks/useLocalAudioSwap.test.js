/* eslint-env jest */
import { renderHook } from "@testing-library/react-native";
import { switchToLocalCopy } from "../localAudioSwap";
import useLocalAudioSwap from "./useLocalAudioSwap";

let mockState = { downloadRegistry: {} };
let mockNetwork = { isConnected: true };
jest.mock("react-redux", () => ({ useSelector: (select) => select(mockState) }));
jest.mock("../context", () => ({ useNetwork: () => mockNetwork }));
jest.mock("../localAudioSwap", () => ({ switchToLocalCopy: jest.fn(() => Promise.resolve()) }));

beforeEach(() => {
  jest.clearAllMocks();
  mockState = { downloadRegistry: {} };
  mockNetwork = { isConnected: true };
});

describe("useLocalAudioSwap", () => {
  it("looks for a file for the track playing as the app starts", () => {
    renderHook(() => useLocalAudioSwap());
    expect(switchToLocalCopy).toHaveBeenCalledTimes(1);
  });

  it("looks again when a download finishes", () => {
    const { rerender } = renderHook(() => useLocalAudioSwap());
    mockState = { downloadRegistry: { "a/japji.m4a": { relativePath: "a/japji.m4a" } } };
    rerender();
    expect(switchToLocalCopy).toHaveBeenCalledTimes(2);
  });

  it("looks again the moment the device is disconnected", () => {
    const { rerender } = renderHook(() => useLocalAudioSwap());
    mockNetwork = { isConnected: false };
    rerender();
    expect(switchToLocalCopy).toHaveBeenCalledTimes(2);
  });

  it("does not look again when nothing it watches changed", () => {
    const { rerender } = renderHook(() => useLocalAudioSwap());
    mockNetwork = { isConnected: null };
    rerender();
    expect(switchToLocalCopy).toHaveBeenCalledTimes(1);
  });
});
