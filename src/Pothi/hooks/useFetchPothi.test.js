/* eslint-env jest */
import { renderHook, waitFor } from "@testing-library/react-native";
import { getShabadFromID } from "@database";
import useFetchPothi from "./useFetchPothi";

jest.mock("react-redux", () => ({ useSelector: (select) => select({}) }));
jest.mock("@common", () => ({
  convertToUnicode: (text) => `uni(${text})`,
  logError: jest.fn(),
  logMessage: jest.fn(),
}));
jest.mock("@database", () => ({ getShabadFromID: jest.fn() }));

// Read Pothi reads every bani of a pothi as one page: the hook fetches them all
// and joins them into one row array, in the pothi's order, with each bani's
// first row tagged so the page can open a headed section for it.

const rows = (baniId, count) =>
  Array.from({ length: count }, (_, i) => ({ id: `${baniId}-${i}`, sequence: i + 1 }));

const fetched = async (banis) => {
  const { result } = renderHook(() => useFetchPothi(banis));
  await waitFor(() => expect(result.current.shabad.length).toBeGreaterThan(0));
  return result.current.shabad;
};

beforeEach(() => {
  jest.clearAllMocks();
  getShabadFromID.mockImplementation((id) => Promise.resolve(rows(id, id === 2 ? 3 : 2)));
});

describe("useFetchPothi", () => {
  it("joins the banis in the pothi's order and tags each bani's first row", async () => {
    // The later bani resolves first; the order must still be the pothi's.
    getShabadFromID.mockImplementation(
      (id) =>
        new Promise((resolve) => {
          setTimeout(() => resolve(rows(id, 2)), id === 7 ? 20 : 0);
        })
    );
    const shabad = await fetched([
      { id: 7, title: "jpu", titleUni: "ਜਪੁ" },
      { id: 2, title: "rhrwis", titleUni: "ਰਹਰਾਸਿ" },
    ]);

    expect(shabad.map((row) => row.id)).toEqual(["7-0", "7-1", "2-0", "2-1"]);
    expect(shabad.filter((row) => row.pothiBaniStart)).toEqual([
      { id: "7-0", sequence: 1, pothiBaniStart: true, pothiBaniId: 7, pothiBaniTitle: "ਜਪੁ" },
      { id: "2-0", sequence: 1, pothiBaniStart: true, pothiBaniId: 2, pothiBaniTitle: "ਰਹਰਾਸਿ" },
    ]);
  });

  it("converts the name when the bani has no Unicode title", async () => {
    const shabad = await fetched([{ id: 2, title: "rhrwis" }]);
    expect(shabad[0].pothiBaniTitle).toBe("uni(rhrwis)");
  });

  it("still reads the rest of the pothi when one bani fails to load", async () => {
    getShabadFromID.mockImplementation((id) =>
      id === 5 ? Promise.reject(new Error("no such bani")) : Promise.resolve(rows(id, 1))
    );
    const shabad = await fetched([
      { id: 5, titleUni: "x" },
      { id: 9, titleUni: "y" },
    ]);
    expect(shabad).toEqual([
      { id: "9-0", sequence: 1, pothiBaniStart: true, pothiBaniId: 9, pothiBaniTitle: "y" },
    ]);
  });

  it("fetches nothing without banis", async () => {
    const { result } = renderHook(() => useFetchPothi(null));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(getShabadFromID).not.toHaveBeenCalled();
    expect(result.current.shabad).toEqual([]);
  });
});
