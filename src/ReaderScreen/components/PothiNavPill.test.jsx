/* eslint-env jest */
import React from "react";

import { fireEvent, render } from "@testing-library/react-native";

import PothiNavPill, { pothiBaniTitle } from "./PothiNavPill";

jest.mock("@rneui/themed", () => {
  const { View } = require("react-native");
  return { Icon: ({ name }) => <View testID={`icon-${name}`} /> };
});

jest.mock("@common", () => {
  const { Text } = require("react-native");
  const theme = {
    ...require("@theme/lightTheme").default,
    c: require("@theme/semanticColors").light,
  };
  return {
    // The theme's type scale reads font names from here.
    constant: require("../../common/constant").default,
    // Marks the conversion, so a test can tell it was applied.
    convertToUnicode: (value) => `uni(${value})`,
    CustomText: ({ children, numberOfLines }) => (
      <Text testID="pill-title" numberOfLines={numberOfLines}>
        {children}
      </Text>
    ),
    STRINGS: {
      PREVIOUS_BANI: "PREVIOUS_BANI",
      NEXT_BANI: "NEXT_BANI",
      formatString: (template, values) => `${template}:${values.title}`,
    },
    useTheme: () => ({ theme }),
    useThemedStyles: (createStyles) => createStyles(theme),
  };
});

const bani = { id: 7, title: "jpu", titleUni: "ਜਪੁ" };

describe("PothiNavPill", () => {
  it("names the bani it opens, in the app's language", () => {
    const { getByRole } = render(<PothiNavPill bani={bani} direction="next" onPress={jest.fn()} />);
    expect(getByRole("button").props.accessibilityLabel).toBe("NEXT_BANI:ਜਪੁ");
  });

  it("says Previous for the bani before", () => {
    const { getByRole } = render(
      <PothiNavPill bani={bani} direction="previous" onPress={jest.fn()} />
    );
    expect(getByRole("button").props.accessibilityLabel).toBe("PREVIOUS_BANI:ਜਪੁ");
  });

  it("points its chevron the way it goes", () => {
    const next = render(<PothiNavPill bani={bani} direction="next" onPress={jest.fn()} />);
    expect(next.queryByTestId("icon-chevron-right")).toBeTruthy();
    expect(next.queryByTestId("icon-chevron-left")).toBeNull();
    const previous = render(<PothiNavPill bani={bani} direction="previous" onPress={jest.fn()} />);
    expect(previous.queryByTestId("icon-chevron-left")).toBeTruthy();
  });

  it("lets a long title wrap to a second line rather than cutting it", () => {
    const { getByTestId } = render(
      <PothiNavPill bani={bani} direction="next" onPress={jest.fn()} />
    );
    expect(getByTestId("pill-title").props.numberOfLines).toBe(2);
  });

  it("hands the bani back when pressed", () => {
    const onPress = jest.fn();
    const { getByRole } = render(<PothiNavPill bani={bani} direction="next" onPress={onPress} />);
    fireEvent.press(getByRole("button"));
    expect(onPress).toHaveBeenCalledWith(bani);
  });

  it("is never shorter than a tap target, and its width is not set for English", () => {
    const { getByRole } = render(<PothiNavPill bani={bani} direction="next" onPress={jest.fn()} />);
    const style = [getByRole("button").props.style].flat().reduce((a, s) => ({ ...a, ...s }), {});
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(style.maxWidth).toBe("50%");
    expect(typeof style.width).not.toBe("number");
  });
});

describe("pothiBaniTitle", () => {
  it("prefers the Unicode title", () => {
    expect(pothiBaniTitle(bani)).toBe("ਜਪੁ");
  });

  it("converts the GurbaniAkhar title when there is no Unicode one", () => {
    expect(pothiBaniTitle({ id: 1, title: "jpu" })).toBe("uni(jpu)");
  });
});
