/* eslint-env jest */
import React from "react";

import { render } from "@testing-library/react-native";

import { setMockState } from "@common/test-utils/mocks/react-redux";

import { remoteThemeRows } from "./__fixtures__/remoteThemes";
import useReaderTheme from "./useReaderTheme";

// The one change the themes we provide allow — a curated picture behind each,
// chosen for each — as the Reader receives it.

let mockMode = "light";
jest.mock("@common/context", () => ({
  __esModule: true,
  default: () => ({ theme: { mode: mockMode } }),
}));
let mockCustom = null;
const mockRows = remoteThemeRows;
jest.mock("./useThemeRegistry", () => ({
  __esModule: true,
  default: () => require("./registry").mergeThemeRegistry({ themes: mockRows }, mockCustom),
}));

const dawn = { id: "dawn", names: { en: "Dawn" }, opacity: 0.25, version: "111111111111" };
const file = "preset-dawn-111111111111.jpg";

let result;
const Probe = () => {
  result = useReaderTheme();
  return null;
};
const read = (state, mode = "light") => {
  mockMode = mode;
  setMockState({
    themePresets: { list: [dawn] },
    presetFiles: { dawn: file },
    themeBackgrounds: {},
    ...state,
  });
  render(<Probe />);
  return result.theme;
};

describe("a picture behind one of our themes, in the Reader", () => {
  it("is drawn behind Light when chosen for Light", () => {
    const theme = read({ theme: "Light", themeBackgrounds: { light: "dawn" } });
    expect(theme.id).toBe("light");
    expect(theme.customImage?.name).toBe(file);
    expect(theme.presetBackground).toEqual({ id: "dawn" });
  });

  it("follows System into whichever appearance the phone is in", () => {
    const backgrounds = { dark: "dawn" };
    expect(
      read({ theme: "Default", themeBackgrounds: backgrounds }, "light").customImage
    ).toBeFalsy();
    expect(
      read({ theme: "Default", themeBackgrounds: backgrounds }, "dark").customImage?.name
    ).toBe(file);
  });

  it("is drawn behind a theme the backend serves, when chosen for it", () => {
    const theme = read({ theme: "puratan", themeBackgrounds: { puratan: "dawn" } });
    expect(theme.id).toBe("puratan");
    expect(theme.customImage?.name).toBe(file);
    expect(theme.presetBackground).toEqual({ id: "dawn" });
  });

  it("is only the one chosen for the theme the Reader is on", () => {
    const backgrounds = { light: "dawn" };
    expect(read({ theme: "puratan", themeBackgrounds: backgrounds }).customImage).toBeFalsy();
    expect(read({ theme: "sanjh", themeBackgrounds: { puratan: "dawn" } }).customImage).toBeFalsy();
  });

  it("is never put behind a Theme Builder theme", () => {
    mockCustom = {
      id: "custom_1",
      name: "Mine",
      backgroundType: "solid",
      backgroundColor: "#202830",
    };
    const theme = read({ theme: "custom", themeBackgrounds: { light: "dawn", dark: "dawn" } });
    mockCustom = null;
    expect(theme.id).toBe("custom");
    expect(theme.presetBackground).toBeUndefined();
  });

  it("is not drawn while this phone has no file for it, or once it is withdrawn", () => {
    const backgrounds = { light: "dawn" };
    expect(
      read({ theme: "Light", themeBackgrounds: backgrounds, presetFiles: {} }).customImage
    ).toBeFalsy();
    expect(
      read({ theme: "Light", themeBackgrounds: backgrounds, themePresets: { list: [] } })
        .customImage
    ).toBeFalsy();
  });
});
