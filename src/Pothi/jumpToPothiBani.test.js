/* eslint-env jest */
import jumpToPothiBani from "./jumpToPothiBani";

it("asks the page to scroll to the divider of the bani at that place", () => {
  const postMessage = jest.fn();
  jumpToPothiBani({ current: { postMessage } }, 2);
  expect(postMessage).toHaveBeenCalledWith(
    JSON.stringify({ bookmark: "pothi-bani-2", behavior: "smooth" })
  );
});

it("passes an instant jump through", () => {
  const postMessage = jest.fn();
  jumpToPothiBani({ current: { postMessage } }, 0, "instant");
  expect(postMessage).toHaveBeenCalledWith(
    JSON.stringify({ bookmark: "pothi-bani-0", behavior: "instant" })
  );
});

it("does nothing when the page is gone", () => {
  expect(() => jumpToPothiBani({ current: null }, 1)).not.toThrow();
  const throwing = {
    current: {
      postMessage: () => {
        throw new Error("gone");
      },
    },
  };
  expect(() => jumpToPothiBani(throwing, 1)).not.toThrow();
});
