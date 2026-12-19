/* eslint-env jest */
import runWithConcurrency from "./runWithConcurrency";

describe("runWithConcurrency", () => {
  it("runs every item with no more than the limit in flight", async () => {
    let inFlight = 0;
    let peak = 0;
    const done = [];
    await runWithConcurrency([1, 2, 3, 4, 5], 2, async (item) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => {
        setTimeout(resolve, 5);
      });
      done.push(item);
      inFlight -= 1;
    });
    expect(done.sort()).toEqual([1, 2, 3, 4, 5]);
    expect(peak).toBe(2);
  });

  it("treats a missing limit as one at a time and handles no items", async () => {
    const order = [];
    await runWithConcurrency(["a", "b"], 0, async (item) => order.push(item));
    expect(order).toEqual(["a", "b"]);
    const worker = jest.fn();
    await runWithConcurrency([], 4, worker);
    expect(worker).not.toHaveBeenCalled();
  });
});
