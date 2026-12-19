/* eslint-env jest */
import { renderHook, waitFor } from "@testing-library/react-native";
import { getShabadFromID } from "@database";
import { getEnglishOverride } from "../../services/banidbV2/englishCache";
import useFetchShabad from "./useFetchShabad";

let mockState = {};
jest.mock("react-redux", () => ({ useSelector: (select) => select(mockState) }));
jest.mock("@common", () => ({ logError: jest.fn(), logMessage: jest.fn() }));
jest.mock("@database", () => ({ getShabadFromID: jest.fn() }));
jest.mock("../../services/banidbV2/englishCache", () => ({
  getEnglishOverride: jest.fn(async () => null),
}));

const ROWS = [{ id: 1, englishTranslations: "One" }];

beforeEach(() => {
  jest.clearAllMocks();
  mockState = { translationSource: "banidb" };
  getShabadFromID.mockResolvedValue(ROWS);
});

const load = async (id) => {
  const { result, rerender } = renderHook(() => useFetchShabad(id));
  await waitFor(() => expect(result.current.shabad).toBe(ROWS));
  return { result, rerender };
};

describe("useFetchShabad", () => {
  it("reads the bani with the bundled English while the legacy source is chosen", async () => {
    await load(2);
    expect(getEnglishOverride).toHaveBeenCalledWith("banidb", 2);
    expect(getShabadFromID.mock.calls[0][10]).toBeNull();
  });

  it("passes the v2 English for the bani when v2 is chosen", async () => {
    mockState = { translationSource: "banidbV2" };
    getEnglishOverride.mockResolvedValue({ 12: "v2 line" });
    await load(2);
    expect(getEnglishOverride).toHaveBeenCalledWith("banidbV2", 2);
    expect(getShabadFromID.mock.calls[0][10]).toEqual({ 12: "v2 line" });
  });

  it("reloads the bani when the source changes", async () => {
    const { rerender } = await load(2);
    mockState = { translationSource: "banidbV2" };
    rerender();
    await waitFor(() => expect(getShabadFromID).toHaveBeenCalledTimes(2));
    expect(getEnglishOverride).toHaveBeenLastCalledWith("banidbV2", 2);
  });
});
