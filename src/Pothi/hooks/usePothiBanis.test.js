/* eslint-env jest */
import { renderHook } from "@testing-library/react-native";
import usePothiBanis from "./usePothiBanis";

const mockBaniList = [
  { id: 2, gurmukhi: "jpu" },
  { id: 4, gurmukhi: "jwpu" },
];
jest.mock("../../HomeScreen/hooks", () => ({
  useBaniList: () => ({ baniListData: mockBaniList }),
}));
jest.mock("@common/pothi/selectors", () => ({
  resolveBanis: (ids, list) => list.filter((bani) => ids.includes(bani.id)),
}));

it("gives the records in the pothi's order, aligned with its ids", () => {
  const { result } = renderHook(() => usePothiBanis([4, 2]));
  expect(result.current.map((bani) => bani.id)).toEqual([4, 2]);
});

it("holds null where the database cannot name a bani, so places still line up", () => {
  const { result } = renderHook(() => usePothiBanis([2, 999, 4]));
  expect(result.current.map((bani) => bani?.id ?? null)).toEqual([2, null, 4]);
});

it("repeats a bani the pothi holds twice", () => {
  const { result } = renderHook(() => usePothiBanis([2, 2]));
  expect(result.current.map((bani) => bani.id)).toEqual([2, 2]);
});
