/* eslint-env jest */
import * as actionTypes from "../actions/actionTypes";
import rootReducer from "../reducer";
import nitnemAutoCompletions from "./completions";

const DAY = "2026-12-30";
const T = 1_800_000_000_000;

// Dispatched as plain objects: the action creators pull in Firebase ESM that
// jest does not transform.
const autoDone = (ids) => ({
  type: actionTypes.MARK_NITNEM_AUTO_DONE,
  payload: { date: DAY, baniIds: ids },
});
const toggle = (baniId, at) => ({
  type: actionTypes.TOGGLE_NITNEM_DONE,
  payload: { date: DAY, baniId, at },
});
const ticked = (state) => state.todaysNitnem.completed[DAY] ?? [];

describe("nitnemAutoCompletions", () => {
  it("takes banis read through and banis heard through, with when", () => {
    const day = {
      reads: [
        { bani_id: 2, completed: 1, completed_at: T },
        { bani_id: 6, completed: 0, completed_at: null },
      ],
      listens: [
        { bani_id: 9, completed: 1, completed_at: T + 5 },
        { bani_id: 4, completed: 0, completed_at: null },
      ],
    };
    expect(nitnemAutoCompletions(day)).toEqual([
      { id: 2, at: T },
      { id: 9, at: T + 5 },
    ]);
  });

  it("is empty for a day with nothing, or no detail", () => {
    expect(nitnemAutoCompletions({ reads: [], listens: [] })).toEqual([]);
    expect(nitnemAutoCompletions({ reads: [] })).toEqual([]);
    expect(nitnemAutoCompletions()).toEqual([]);
  });

  describe("ticking Today's Nitnem from a listen", () => {
    const heardJaap = (at) => ({
      reads: [],
      listens: [{ bani_id: 4, completed: 1, completed_at: at }],
    });

    it("ticks the bani heard through", () => {
      const state = rootReducer(undefined, autoDone(nitnemAutoCompletions(heardJaap(T))));
      expect(ticked(state)).toEqual([4]);
    });

    it("keeps an un-tick when the same listen is reported again", () => {
      let state = rootReducer(undefined, autoDone(nitnemAutoCompletions(heardJaap(T))));
      state = rootReducer(state, toggle(4, T + 1000));
      state = rootReducer(state, autoDone(nitnemAutoCompletions(heardJaap(T))));
      expect(ticked(state)).toEqual([]);
    });

    it("ticks again for a new listen after the un-tick", () => {
      let state = rootReducer(undefined, autoDone(nitnemAutoCompletions(heardJaap(T))));
      state = rootReducer(state, toggle(4, T + 1000));
      state = rootReducer(state, autoDone(nitnemAutoCompletions(heardJaap(T + 60_000))));
      expect(ticked(state)).toEqual([4]);
    });
  });
});
