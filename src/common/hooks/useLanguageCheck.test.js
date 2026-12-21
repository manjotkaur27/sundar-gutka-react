import { renderHook } from "@testing-library/react-native";
import useLanguageCheck from "./useLanguageCheck";

let mockState;
const mockDispatch = jest.fn();
jest.mock("react-redux", () => ({
  useSelector: (select) => select(mockState),
  useDispatch: () => mockDispatch,
}));
jest.mock("../actions", () => ({ setLanguage: (value) => ({ type: "SET_LANGUAGE", value }) }));

const check = (language) => {
  mockState = { language };
  return renderHook(() => useLanguageCheck());
};

describe("useLanguageCheck", () => {
  beforeEach(() => mockDispatch.mockClear());

  it("moves the old English entry to the default", () => {
    check("en-US");
    expect(mockDispatch).toHaveBeenCalledWith({ type: "SET_LANGUAGE", value: "DEFAULT" });
  });

  it("moves a missing or unknown language to the default", () => {
    check(undefined);
    check("de");
    expect(mockDispatch).toHaveBeenCalledTimes(2);
    expect(mockDispatch).toHaveBeenNthCalledWith(2, { type: "SET_LANGUAGE", value: "DEFAULT" });
  });

  it("leaves a listed language alone", () => {
    ["DEFAULT", "pa", "hi", "es", "fr", "it"].forEach(check);
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it("checks again when the language changes, as a sync does", () => {
    const hook = check("pa");
    mockState = { language: "en-US" };
    hook.rerender();
    expect(mockDispatch).toHaveBeenCalledWith({ type: "SET_LANGUAGE", value: "DEFAULT" });
  });
});
