/* eslint-env jest */
import * as actionTypes from "../actions/actionTypes";
import rootReducer from "../reducer";
import continueWay from "./continueWay";

const POTHI = "default_morning_nitnem";
const IDS = [2, 4, 6, 9, 10];
const T = 1_800_000_000_000;

// Dispatched as a plain object: the action creators pull in Firebase ESM that
// jest does not transform.
const opened = (state, key, at) =>
  rootReducer(state, { type: actionTypes.SET_READER_OPENED, value: { key: String(key), at } });
const openedAt = (...opens) =>
  opens.reduce((state, [key, at]) => opened(state, key, at), undefined).readerOpenedAt;

describe("continueWay", () => {
  it("opens the bani on its own when the pothi was never read whole", () => {
    expect(continueWay({ pothiId: POTHI, baniIds: IDS, openedAt: openedAt([2, T]) })).toBe("bani");
    expect(continueWay({ pothiId: POTHI, baniIds: IDS, openedAt: {} })).toBe("bani");
    expect(continueWay({ pothiId: POTHI, baniIds: IDS, openedAt: undefined })).toBe("bani");
  });

  it("opens the pothi when the pothi was opened after every one of its banis", () => {
    const at = openedAt([2, T], [4, T + 1], [`pothi-${POTHI}`, T + 2]);
    expect(continueWay({ pothiId: POTHI, baniIds: IDS, openedAt: at })).toBe("pothi");
  });

  it("opens the pothi when none of its banis was ever opened on its own", () => {
    const at = openedAt([`pothi-${POTHI}`, T]);
    expect(continueWay({ pothiId: POTHI, baniIds: IDS, openedAt: at })).toBe("pothi");
  });

  it("goes back to single banis once one of them is opened after the pothi", () => {
    const at = openedAt([`pothi-${POTHI}`, T], [9, T + 1]);
    expect(continueWay({ pothiId: POTHI, baniIds: IDS, openedAt: at })).toBe("bani");
  });

  it("ignores banis outside the Nitnem, and other pothis", () => {
    const at = openedAt([`pothi-${POTHI}`, T], [31, T + 1], ["pothi-p_other", T + 2]);
    expect(continueWay({ pothiId: POTHI, baniIds: IDS, openedAt: at })).toBe("pothi");
  });

  it("opens the bani on its own when there is no Morning Nitnem pothi", () => {
    const at = openedAt([`pothi-${POTHI}`, T]);
    expect(continueWay({ pothiId: null, baniIds: IDS, openedAt: at })).toBe("bani");
  });

  it("keeps the latest open of each key", () => {
    const at = openedAt([`pothi-${POTHI}`, T], [2, T + 1], [`pothi-${POTHI}`, T + 2]);
    expect(at[`pothi-${POTHI}`]).toBe(T + 2);
    expect(continueWay({ pothiId: POTHI, baniIds: IDS, openedAt: at })).toBe("pothi");
  });
});
