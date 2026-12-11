import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, Text as RNText, View } from "react-native";
import { useDispatch, useSelector, useStore } from "react-redux";
import {
  buildCustomReaderTheme,
  CUSTOM_THEME_ID,
  gradientDirection,
  sameThemeDefinition,
} from "@theme/reader/customTheme";
import { pruneThemeImages, themeImageUri } from "@theme/reader/customThemeImage";
import { DEFAULT_PICTURE_LAYOUT } from "@theme/reader/pictureLayout";
import {
  sameThemeBackground,
  themeBackgroundEntry,
  withChosenBackground,
} from "@theme/reader/themePresets";
import { useThemeImageOnDevice } from "@theme/reader/useCustomThemeImage";
import useThemeRegistry from "@theme/reader/useThemeRegistry";
import { dark as darkColors, light as lightColors } from "@theme/semanticColors";
import PropTypes from "prop-types";
import {
  applyTheme,
  renameCustomTheme,
  saveCustomTheme,
  setCustomTheme,
  setThemeBackground,
} from "@common/actions";
import useTokens from "@common/hooks/useTokens";
import { CloseIcon, RefreshIcon } from "@common/icons";
import {
  constant,
  SafeArea,
  showConfirm,
  StatusBarComponent,
  STRINGS,
  useBackHandler,
} from "@common";
import {
  releaseTriedPresets,
  usePresetPickerRefresh,
} from "../../services/themePresets/useThemePresets";
import { getBaniFontFaces, getFontSizes } from "../components/comon/strings";
import { themeLabel, themeOptions } from "../Themes/options";
import BuiltInPictureSection from "./components/BuiltInPictureSection";
import ColorPickerModal from "./components/ColorPickerModal";
import DecorativeIcon from "./components/DecorativeIcon";
import FlowFooter from "./components/FlowFooter";
import FlowScreen from "./components/FlowScreen";
import LivePreviewCard from "./components/LivePreviewCard";
import SaveThemeModal, { SAVE_MODES } from "./components/SaveThemeModal";
import Swatch from "./components/Swatch";
import { checkThemeContrast } from "./contrastCheck";
import { defaultDraft, definitionFromDraft, draftFromTheme, newThemeId } from "./draft";
import {
  alignChoiceFor,
  blendChoices,
  blendIdFor,
  choiceIdFor,
  colorChoices,
  groundChoices,
  pauseChoices,
  pauseIdFor,
  STEPS,
  suggestedName,
} from "./flow";
import AlignStep from "./steps/AlignStep";
import BackgroundStep from "./steps/BackgroundStep";
import ColorStep from "./steps/ColorStep";
import HomeView from "./steps/HomeView";
import LettersStep from "./steps/LettersStep";
import PausesStep from "./steps/PausesStep";
import ReviewView from "./steps/ReviewView";
import SizeStep from "./steps/SizeStep";
import useConfirmDeleteTheme from "./useConfirmDeleteTheme";

// The colours the user picks beyond the background: their names, and where
// the built theme keeps the colour it works out when the field is automatic,
// so the field shows the one in use.
const COLOR_FIELDS = {
  accentColor: {
    labelKey: "accent_color",
    automatic: (theme) => theme.app.accent,
  },
  translationColor: {
    labelKey: "translation_color",
    automatic: (theme) => theme.text.translation.color,
  },
  transliterationColor: {
    labelKey: "transliteration_color",
    automatic: (theme) => theme.text.transliteration.color,
  },
  vishraamLongColor: {
    labelKey: "long_vishraam",
    automatic: (theme) => theme.vishraam.main,
  },
  vishraamShortColor: {
    labelKey: "short_vishraam",
    automatic: (theme) => theme.vishraam.yamki,
  },
};

const VIEWS = { home: "home", step: "step", review: "review", builtIn: "builtIn" };
const SUMMARY_SWATCH = 32;
const LAST_STEP = STEPS.length - 1;

const imagesIn = (themes) => themes.map((t) => t?.backgroundImage).filter(Boolean);

// A built-in theme as opened for its picture: the one saved for it, if any.
const builtInChoiceFor = (id, themeBackgrounds) => {
  const saved = themeBackgroundEntry(themeBackgrounds?.[id]);
  return {
    id,
    presetId: saved?.preset ?? null,
    layout: saved?.layout ?? DEFAULT_PICTURE_LAYOUT,
  };
};

// The Theme Builder, as a guided flow: a first screen of themes, one question
// per screen for a new theme (STEPS), and a review of the whole theme before
// it is kept, from which any one question can be revisited.
//
// The questions edit a DRAFT held here. Every theme the app wears is a saved
// one, so:
//   • Save saves the draft — over the theme being edited, or as a new one;
//   • "Use this theme" on a theme being edited saves the changes into it and
//     applies it;
//   • on a theme never saved it asks for its name first ("Save and Apply").
// Saving the theme the app is wearing changes what it wears too: the applied
// theme IS that saved theme (linked by id). Leaving a draft with unsaved
// changes asks first, so an edit is never dropped without the user choosing to.
//
// The saved themes and the applied one live in the store — one copy each —
// so this screen, the Themes menu and the Reader always agree.
//
// The themes we provide — Light, Dark and the ones the backend serves — can be
// opened too, but cannot be changed: all a built-in theme takes is one of our
// curated pictures behind it (the `themeBackgrounds` setting). Opening one
// shows that picker alone; Save stores the picture, "Use this theme" stores it
// and puts the theme on the app.
const ThemeBuilder = ({ navigation, route = undefined }) => {
  const dispatch = useDispatch();
  const store = useStore();
  const { c, layout, isDark } = useTokens();
  const language = useSelector((state) => state.language);
  const fontSize = useSelector((state) => state.fontSize);
  const themeSetting = useSelector((state) => state.theme);
  const ownFontFace = useSelector((state) => state.ownBaniFontFace || state.baniFontFace);
  const savedThemes = useSelector((state) => state.savedCustomThemes);
  const applied = useSelector((state) => state.customThemeConfig);
  const refusedImages = useSelector((state) => state.refusedThemeImages);
  const presetFiles = useSelector((state) => state.presetFiles);
  const presets = useSelector((state) => state.themePresets?.list);
  const themeBackgrounds = useSelector((state) => state.themeBackgrounds);
  const registry = useThemeRegistry();
  usePresetPickerRefresh();

  const defaults = useMemo(
    () => defaultDraft(isDark ? darkColors : lightColors, ownFontFace, fontSize),
    [isDark, ownFontFace, fontSize]
  );
  // The saved theme the app is wearing, if it is wearing one.
  const appliedId =
    themeSetting === CUSTOM_THEME_ID && savedThemes.some((t) => t.id === applied?.id)
      ? applied.id
      : null;
  // "Create Theme" in the Themes menu goes straight to the first question;
  // Back from it then returns there.
  const startedNew = route?.params?.start === "new";
  // Edit in a theme's menu there opens that theme straight away — a saved one
  // on its review, one of ours on its picture — and Back returns there too.
  const openedFromMenu = Boolean(route?.params?.edit || route?.params?.builtIn);
  const [editedTheme] = useState(() =>
    route?.params?.edit ? savedThemes.find((t) => t.id === route.params.edit) ?? null : null
  );
  const [view, setView] = useState(() => {
    if (startedNew) return VIEWS.step;
    if (editedTheme) return VIEWS.review;
    if (route?.params?.builtIn) return VIEWS.builtIn;
    return VIEWS.home;
  });
  const [stepIndex, setStepIndex] = useState(0);
  // A question opened from the review returns to it, rather than going on.
  const [fromReview, setFromReview] = useState(false);
  const [draft, setDraft] = useState(() =>
    editedTheme ? draftFromTheme(editedTheme, defaults) : defaults
  );
  const [loadedId, setLoadedId] = useState(editedTheme?.id ?? null);
  const [picking, setPicking] = useState(null);
  const [nameDialog, setNameDialog] = useState(null);
  // The built-in theme opened instead of a draft — `{ id, presetId, layout }`,
  // the picture and its crop as chosen here — or null.
  const [builtIn, setBuiltIn] = useState(() =>
    route?.params?.builtIn ? builtInChoiceFor(route.params.builtIn, themeBackgrounds) : null
  );
  // The built-in theme's choice as the setting would store it, or null for none.
  const builtInChoice = useMemo(
    () => (builtIn?.presetId ? { preset: builtIn.presetId, layout: builtIn.layout } : null),
    [builtIn]
  );

  // Every built-in theme, in the Themes menu's order and named as it names
  // them: `record` wears the picture saved for it, `plain` none.
  const builtInThemes = useMemo(
    () =>
      themeOptions(registry)
        .filter((option) => option.record)
        .map((option) => ({
          id: option.record.id,
          value: option.value,
          label: themeLabel(option, language, STRINGS),
          plain: option.record,
          record: withChosenBackground(option.record, {
            backgrounds: themeBackgrounds,
            presets,
            files: presetFiles,
          }),
        })),
    [registry, language, themeBackgrounds, presets, presetFiles]
  );
  const builtInTheme = builtIn ? builtInThemes.find((t) => t.id === builtIn.id) ?? null : null;
  // The opened built-in theme as it looks with the picture chosen here.
  const builtInPreview = useMemo(
    () =>
      builtInTheme
        ? withChosenBackground(builtInTheme.plain, {
            backgrounds: { [builtInTheme.id]: builtInChoice },
            presets,
            files: presetFiles,
          })
        : null,
    [builtInTheme, builtInChoice, presets, presetFiles]
  );

  const fontFaces = useMemo(() => getBaniFontFaces(STRINGS), [language]);
  const fontSizes = useMemo(() => getFontSizes(STRINGS), [language]);
  // The size the theme reads at: its own, or — a theme saved before it carried
  // one — the app's.
  const themeSize = draft.fontSize ?? fontSize;
  // A theme synced from another phone can name an image this one never had.
  // Until one is picked here it shows as its background colour, so that is
  // what is previewed and what its contrast is measured against.
  const imageOnDevice = useThemeImageOnDevice(draft.backgroundImage);
  const shown = useMemo(
    () => (imageOnDevice ? draft : { ...draft, backgroundImage: null }),
    [draft, imageOnDevice]
  );
  const report = useMemo(() => checkThemeContrast(shown), [shown]);
  const loadedTheme = savedThemes.find((t) => t.id === loadedId) || null;
  const update = useCallback((patch) => setDraft((d) => ({ ...d, ...patch })), []);

  // What each colour comes out as when left automatic: the theme built with
  // only that field cleared, so the rest of the draft still counts.
  const automaticTheme = useCallback(
    (fields) =>
      buildCustomReaderTheme({ ...shown, ...Object.fromEntries(fields.map((f) => [f, null])) }),
    [shown]
  );

  // A photo the account refused comes off the draft too, as it came off the
  // saved theme — left here, the next Save would send it again.
  const draftImageRefused = Boolean(
    draft.backgroundImage && refusedImages?.includes(draft.backgroundImage)
  );
  // A curated picture's file, as it arrives (or a newer version of it): the
  // draft shows what is on this phone for the preset it names.
  const draftPresetFile = draft.backgroundPresetId
    ? presetFiles?.[draft.backgroundPresetId] ?? null
    : undefined;
  useEffect(() => {
    if (draftPresetFile === undefined) return;
    setDraft((d) =>
      d.backgroundImage === draftPresetFile ? d : { ...d, backgroundImage: draftPresetFile }
    );
  }, [draftPresetFile]);

  useEffect(() => {
    if (!draftImageRefused) return;
    setDraft((d) => ({
      ...d,
      backgroundImage: null,
      backgroundImageId: null,
      backgroundType: d.backgroundType === "image" ? "solid" : d.backgroundType,
    }));
  }, [draftImageRefused]);
  // Changed since it was loaded — or, for a theme never saved, since it was
  // started. What leaving and "Use this theme" both ask about.
  const draftDirty = useMemo(
    () =>
      !sameThemeDefinition(
        loadedTheme || definitionFromDraft(defaults),
        definitionFromDraft(draft)
      ),
    [loadedTheme, defaults, draft]
  );
  const isDirty = builtIn
    ? !sameThemeBackground(builtInChoice, themeBackgrounds?.[builtIn.id] ?? null)
    : draftDirty;

  // An image no theme refers to any more is deleted: one replaced or removed
  // in the draft, or one belonging to a deleted theme. Leaving the screen
  // drops the draft, so its unsaved image goes too.
  useEffect(() => {
    pruneThemeImages([...imagesIn(savedThemes), ...imagesIn([applied]), draft.backgroundImage]);
  }, [savedThemes, applied, draft.backgroundImage]);
  useEffect(
    () => () => {
      releaseTriedPresets();
      const state = store.getState();
      pruneThemeImages([
        ...imagesIn(state.savedCustomThemes),
        ...imagesIn([state.customThemeConfig]),
      ]);
    },
    [store]
  );

  const startOver = useCallback(() => {
    setDraft(defaults);
    setLoadedId(null);
    setBuiltIn(null);
  }, [defaults]);

  const goHome = useCallback(() => {
    startOver();
    setFromReview(false);
    setStepIndex(0);
    setView(VIEWS.home);
  }, [startOver]);

  // Dropping a draft or a picture asks first when there are changes to drop.
  const discardThen = useCallback(
    (then) => {
      if (!isDirty) {
        then();
        return;
      }
      showConfirm({
        title: STRINGS.discard_changes_title,
        message: STRINGS.discard_changes_message,
        cancelText: STRINGS.keep_editing,
        confirmText: STRINGS.discard,
        destructive: true,
        onConfirm: then,
      });
    },
    [isDirty]
  );

  // Out of the builder only from its first screen — or from the first
  // question, when that is where it was opened. iOS's edge swipe would leave
  // from any screen without asking, so it is on only there; it is switched off
  // rather than intercepted because a dialog opened from an intercepted native
  // swipe can freeze iOS (react-native-screens #2125).
  const canSwipeOut = view === VIEWS.home && !isDirty;
  useEffect(() => {
    navigation.setOptions?.({ gestureEnabled: canSwipeOut });
  }, [navigation, canSwipeOut]);

  // Header back and Android's back both come here: one screen back in the
  // flow, and out of the builder from where it was opened.
  const handleBackPress = useCallback(() => {
    if (view === VIEWS.home) {
      navigation.goBack();
    } else if (view === VIEWS.builtIn) {
      discardThen(openedFromMenu ? () => navigation.goBack() : goHome);
    } else if (view === VIEWS.review) {
      if (loadedId) {
        discardThen(openedFromMenu ? () => navigation.goBack() : goHome);
      } else {
        setStepIndex(LAST_STEP);
        setView(VIEWS.step);
      }
    } else if (fromReview) {
      setFromReview(false);
      setView(VIEWS.review);
    } else if (stepIndex > 0) {
      setStepIndex((i) => i - 1);
    } else {
      discardThen(startedNew ? () => navigation.goBack() : goHome);
    }
    return true;
  }, [
    view,
    navigation,
    discardThen,
    goHome,
    loadedId,
    fromReview,
    stepIndex,
    startedNew,
    openedFromMenu,
  ]);
  useBackHandler(handleBackPress);

  const createTheme = () => {
    startOver();
    setStepIndex(0);
    setFromReview(false);
    setView(VIEWS.step);
  };

  const openTheme = useCallback(
    (theme) => {
      setDraft(draftFromTheme(theme, defaults));
      setLoadedId(theme.id);
      setBuiltIn(null);
      setView(VIEWS.review);
    },
    [defaults]
  );

  const openBuiltIn = useCallback(
    (theme) => {
      setDraft(defaults);
      setLoadedId(null);
      setBuiltIn(builtInChoiceFor(theme.id, themeBackgrounds));
      setView(VIEWS.builtIn);
    },
    [defaults, themeBackgrounds]
  );
  // A built-in theme the backend withdrew while it was open leaves the builder.
  useEffect(() => {
    if (builtIn && !builtInTheme) goHome();
  }, [builtIn, builtInTheme, goHome]);

  const confirmDelete = useConfirmDeleteTheme();

  const confirmReset = useCallback(
    () =>
      showConfirm({
        title: STRINGS.reset_theme_settings,
        message: STRINGS.reset_theme_message,
        cancelText: STRINGS.cancel,
        confirmText: STRINGS.reset,
        destructive: true,
        onConfirm: () => {
          startOver();
          setStepIndex(0);
          setFromReview(false);
          setView(VIEWS.step);
        },
      }),
    [startOver]
  );

  // Puts a saved theme on the app and closes the builder.
  const wear = (theme) => {
    dispatch(setCustomTheme(theme));
    dispatch(applyTheme(CUSTOM_THEME_ID));
    navigation.goBack();
  };

  const onNamed = (name, { asNew }) => {
    if (nameDialog.mode === SAVE_MODES.rename) {
      dispatch(renameCustomTheme(nameDialog.theme.id, name));
      return;
    }
    const id = loadedId && !asNew ? loadedId : newThemeId(savedThemes);
    const saved = definitionFromDraft(draft, { id, name });
    dispatch(saveCustomTheme(saved));
    if (nameDialog.mode === SAVE_MODES.saveAndApply) {
      wear(saved);
      return;
    }
    // Saved over the theme the app is wearing: its colours change with it,
    // and choosing it again brings its letters and its size too.
    if (id === appliedId) dispatch(applyTheme(CUSTOM_THEME_ID));
    // Kept for later: back to the themes, where it is now listed.
    goHome();
  };

  // The picture chosen for the opened built-in theme, and its crop, kept.
  const saveBuiltIn = () => {
    dispatch(setThemeBackground(builtIn.id, builtInChoice));
    goHome();
  };

  const applyBuiltIn = () => {
    dispatch(setThemeBackground(builtIn.id, builtInChoice));
    dispatch(applyTheme(builtInTheme.value));
    navigation.goBack();
  };

  const applyDraft = () => {
    if (!loadedTheme) {
      setNameDialog({ mode: SAVE_MODES.saveAndApply });
      return;
    }
    if (!isDirty) {
      wear(loadedTheme);
      return;
    }
    const saved = definitionFromDraft(draft, { id: loadedTheme.id, name: loadedTheme.name });
    dispatch(saveCustomTheme(saved));
    wear(saved);
  };

  // The colour a field shows: the one picked, or the one worked out for it.
  const shownColor = (key) =>
    draft[key] ?? (report.theme && COLOR_FIELDS[key].automatic?.(report.theme)) ?? c.textPrimary;

  const colorField = (key) => ({
    key,
    label: STRINGS[COLOR_FIELDS[key].labelKey],
    color: shownColor(key),
    automatic: draft[key] === null,
    onPress: () => setPicking(key),
  });

  // Header actions are icons, like the reset in Edit Bani Order: a text label
  // there took so much of the bar that a translated title broke mid-word.
  const headerAction = ({ Icon, label, onPress, testID }) => (
    <Pressable
      key={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={layout.hitSlop}
      testID={testID}
      style={({ pressed }) => ({
        width: layout.header.actionSize,
        height: layout.header.actionSize,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Icon size={layout.header.iconSize} color={c.headerFg} />
    </Pressable>
  );
  const resetAction = headerAction({
    Icon: RefreshIcon,
    label: STRINGS.reset_theme_settings,
    onPress: confirmReset,
    testID: "reset-theme",
  });
  // Out of making or editing a theme from any of its screens, back to where it
  // was started — asking first when there are changes to drop.
  const exitAction = headerAction({
    Icon: CloseIcon,
    label: STRINGS.exit,
    onPress: () => discardThen(startedNew || openedFromMenu ? () => navigation.goBack() : goHome),
    testID: "exit-theme",
  });

  // ── One question ──────────────────────────────────────────────────────────

  const colorStep = (field) => {
    const item = COLOR_FIELDS[field];
    const auto = automaticTheme([field]);
    const automatic = auto ? item.automatic(auto) : shownColor(field);
    return (
      <ColorStep
        label={STRINGS[item.labelKey]}
        value={draft[field]}
        automatic={automatic}
        choices={colorChoices(field, shown, report.theme, automatic)}
        onChange={(hex) => update({ [field]: hex })}
        onCustom={() => setPicking(field)}
        testID={`swatch-${field}`}
      />
    );
  };

  const stepContent = (step) => {
    switch (step.key) {
      case "background":
        return (
          <BackgroundStep
            backgroundType={draft.backgroundType}
            backgroundColor={draft.backgroundColor}
            ownGround={defaults.backgroundColor}
            gradientStops={draft.gradientStops}
            gradientDirectionKey={draft.gradientDirectionKey}
            backgroundImage={draft.backgroundImage}
            backgroundPresetId={draft.backgroundPresetId}
            imageOnDevice={imageOnDevice}
            backgroundImageOpacity={draft.backgroundImageOpacity}
            backgroundImageLayout={draft.backgroundImageLayout}
            onChange={update}
          />
        );
      case "letters":
        return (
          <LettersStep
            fontFamily={draft.fontFamily}
            fontFaces={fontFaces}
            onChange={(fontFamily) => update({ fontFamily })}
          />
        );
      case "size":
        return (
          <SizeStep
            value={themeSize}
            sizes={fontSizes}
            onChange={(size) => update({ fontSize: size })}
          />
        );
      case "align":
        return (
          <AlignStep value={draft.verseAlign} onChange={(verseAlign) => update({ verseAlign })} />
        );
      case "vishraam": {
        const auto = automaticTheme(["vishraamLongColor", "vishraamShortColor"]);
        return report.theme ? (
          <PausesStep
            theme={report.theme}
            value={{ long: draft.vishraamLongColor, short: draft.vishraamShortColor }}
            automatic={{
              long: auto?.vishraam.main ?? shownColor("vishraamLongColor"),
              short: auto?.vishraam.yamki ?? shownColor("vishraamShortColor"),
            }}
            choices={pauseChoices(shown, auto ?? report.theme)}
            fields={[colorField("vishraamLongColor"), colorField("vishraamShortColor")]}
            onChange={({ long, short }) =>
              update({ vishraamLongColor: long, vishraamShortColor: short })
            }
          />
        ) : null;
      }
      default:
        return colorStep(step.field);
    }
  };

  // ── The review: every question, and what it is now ───────────────────────

  const swatch = (color) => <Swatch size={SUMMARY_SWATCH} ground={color} />;
  const colorValue = (field) => {
    if (draft[field] === null) return STRINGS.recommended;
    const choices = colorChoices(field, shown, report.theme);
    const id = choiceIdFor(draft[field], choices);
    const named = choices.find((choice) => choice.id === id);
    return named ? STRINGS[named.nameKey] : STRINGS.custom_color;
  };
  const backgroundValue = () => {
    if (draft.backgroundType === "gradient") {
      const blends = blendChoices();
      const id = blendIdFor(draft.gradientStops, blends);
      const named = blends.find((b) => b.id === id);
      return `${STRINGS.background_blend} · ${
        named ? STRINGS[named.nameKey] : STRINGS.custom_color
      }`;
    }
    if (draft.backgroundType === "image") return STRINGS.background_picture;
    const choices = groundChoices(defaults.backgroundColor);
    const named = choices.find((g) => g.id === choiceIdFor(draft.backgroundColor, choices));
    let name = STRINGS.custom_color;
    if (named) name = named.nameKey ? STRINGS[named.nameKey] : STRINGS.recommended;
    return `${STRINGS.background_plain} · ${name}`;
  };
  const pauseValue = () => {
    const long = draft.vishraamLongColor;
    const short = draft.vishraamShortColor;
    if (long === null && short === null) return STRINGS.recommended;
    const choices = pauseChoices(
      shown,
      automaticTheme(["vishraamLongColor", "vishraamShortColor"])
    );
    const named = choices.find((choice) => choice.id === pauseIdFor(long, short, choices));
    return named
      ? STRINGS.pause_pair
          .replace("{long}", STRINGS[named.longKey])
          .replace("{short}", STRINGS[named.shortKey])
      : STRINGS.custom_colors;
  };
  const backgroundVisual = () => {
    const direction = gradientDirection(draft.gradientDirectionKey);
    return (
      <Swatch
        size={SUMMARY_SWATCH}
        ground={draft.backgroundColor}
        gradient={
          draft.backgroundType === "gradient"
            ? { stops: draft.gradientStops, start: direction.start, end: direction.end }
            : null
        }
        image={
          shown.backgroundType === "image" && shown.backgroundImage
            ? themeImageUri(shown.backgroundImage)
            : null
        }
        imageOpacity={draft.backgroundImageOpacity}
      />
    );
  };
  const openStep = (index) => {
    setStepIndex(index);
    setFromReview(true);
    setView(VIEWS.step);
  };
  const reviewRows = () => {
    const values = {
      background: backgroundValue(),
      letters: fontFaces.find((f) => f.key === draft.fontFamily)?.title ?? draft.fontFamily,
      size: fontSizes.find((s) => s.key === themeSize)?.title ?? themeSize,
      align: STRINGS[alignChoiceFor(draft.verseAlign).titleKey],
      translation: colorValue("translationColor"),
      transliteration: colorValue("transliterationColor"),
      vishraam: pauseValue(),
      accent: colorValue("accentColor"),
    };
    const visuals = {
      background: backgroundVisual(),
      letters: (
        <RNText
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          // A picture of the letters, the size of the swatches beside it: the
          // text size grows the words in the row, not this.
          allowFontScaling={false}
          style={{ fontFamily: draft.fontFamily, fontSize: SUMMARY_SWATCH, color: c.textPrimary }}
        >
          {/* ੴ in the encoding the Reader gives this font (see constants). */}
          {draft.fontFamily === constant.BALOO_PAAJI ? "ੴ" : "<>"}
        </RNText>
      ),
      size: <DecorativeIcon name="format-size" size={SUMMARY_SWATCH} color={c.textPrimary} />,
      align: (
        <DecorativeIcon
          name={alignChoiceFor(draft.verseAlign).icon}
          size={SUMMARY_SWATCH}
          color={c.textPrimary}
        />
      ),
      translation: swatch(shownColor("translationColor")),
      transliteration: swatch(shownColor("transliterationColor")),
      vishraam: (
        <View style={{ flexDirection: "row" }}>
          {swatch(shownColor("vishraamLongColor"))}
          <View style={{ marginStart: -SUMMARY_SWATCH / 3 }}>
            {swatch(shownColor("vishraamShortColor"))}
          </View>
        </View>
      ),
      accent: swatch(shownColor("accentColor")),
    };
    return STEPS.map((step, index) => ({
      key: step.key,
      label: STRINGS[step.labelKey],
      value: values[step.key],
      visual: visuals[step.key],
      onPress: () => openStep(index),
    }));
  };

  // ── The screen ───────────────────────────────────────────────────────────

  let screen;
  if (view === VIEWS.home) {
    screen = (
      <FlowScreen
        headerTitle={STRINGS.theme_builder}
        onBack={handleBackPress}
        testID="builder-home"
      >
        <HomeView
          savedThemes={savedThemes}
          appliedThemeId={appliedId}
          builtInThemes={builtInThemes}
          appliedValue={themeSetting}
          onCreate={createTheme}
          onOpenTheme={openTheme}
          onRenameTheme={(theme) => setNameDialog({ mode: SAVE_MODES.rename, theme })}
          onDeleteTheme={confirmDelete}
          onOpenBuiltIn={openBuiltIn}
        />
      </FlowScreen>
    );
  } else if (view === VIEWS.builtIn && builtInTheme) {
    screen = (
      <FlowScreen
        headerTitle={builtInTheme.label}
        onBack={handleBackPress}
        hint={STRINGS.built_in_theme_picture_hint}
        footer={
          <FlowFooter
            primary={{ title: STRINGS.use_this_theme, onPress: applyBuiltIn, testID: "use-theme" }}
            secondary={[{ title: STRINGS.save_theme, onPress: saveBuiltIn, testID: "save-theme" }]}
          />
        }
        testID="builder-built-in"
      >
        {builtInPreview ? (
          <View style={{ marginHorizontal: -layout.screenGutter, marginTop: -layout.screenGutter }}>
            <LivePreviewCard theme={builtInPreview} />
          </View>
        ) : null}
        <BuiltInPictureSection
          presetId={builtIn.presetId}
          layout={builtIn.layout}
          ground={builtInTheme.plain.background.color}
          // A different picture starts uncropped.
          onChange={(presetId) =>
            setBuiltIn((b) => ({ ...b, presetId, layout: DEFAULT_PICTURE_LAYOUT }))
          }
          onLayoutChange={(crop) => setBuiltIn((b) => ({ ...b, layout: crop }))}
        />
      </FlowScreen>
    );
  } else if (view === VIEWS.review && report.theme) {
    screen = (
      <FlowScreen
        headerTitle={STRINGS.theme_builder}
        onBack={handleBackPress}
        title={loadedTheme ? loadedTheme.name : STRINGS.review_title}
        hint={STRINGS.review_hint}
        headerActions={[resetAction, exitAction]}
        footer={
          <FlowFooter
            primary={{ title: STRINGS.use_this_theme, onPress: applyDraft, testID: "use-theme" }}
            secondary={[
              {
                title: STRINGS.save_theme,
                onPress: () => setNameDialog({ mode: SAVE_MODES.save }),
                testID: "save-theme",
              },
            ]}
          />
        }
        testID="builder-review"
      >
        <ReviewView
          previewTheme={report.theme}
          fontSize={themeSize}
          warnings={report.warnings}
          hasImage={shown.backgroundType === "image" && Boolean(shown.backgroundImage)}
          rows={reviewRows()}
        />
      </FlowScreen>
    );
  } else if (report.theme) {
    const step = STEPS[stepIndex];
    let nextTitle = STRINGS.NEXT;
    if (fromReview) nextTitle = STRINGS.DONE;
    else if (stepIndex === LAST_STEP) nextTitle = STRINGS.see_my_theme;
    const next = () => {
      if (fromReview || stepIndex === LAST_STEP) {
        setFromReview(false);
        setView(VIEWS.review);
      } else {
        setStepIndex((i) => i + 1);
      }
    };
    screen = (
      // Keyed by step, so each step opens at its top rather than scrolled to
      // where the one before it was left.
      <FlowScreen
        key={step.key}
        headerTitle={STRINGS.step_of
          .replace("{current}", String(stepIndex + 1))
          .replace("{total}", String(STEPS.length))}
        onBack={handleBackPress}
        progress={{ current: stepIndex + 1, total: STEPS.length }}
        title={STRINGS[step.labelKey]}
        hint={step.hintKey ? STRINGS[step.hintKey] : null}
        headerActions={exitAction}
        footer={<FlowFooter primary={{ title: nextTitle, onPress: next, testID: "step-next" }} />}
        testID={`builder-step-${step.key}`}
      >
        <View style={{ marginHorizontal: -layout.screenGutter, marginTop: -layout.screenGutter }}>
          {/* The size step draws the lines at the size being chosen. */}
          <LivePreviewCard
            theme={report.theme}
            focus={step.focus}
            fontSize={step.key === "size" ? themeSize : undefined}
          />
        </View>
        {stepContent(step)}
      </FlowScreen>
    );
  } else {
    screen = null;
  }

  return (
    <SafeArea backgroundColor={c.backgroundAlt} edges={["bottom", "left", "right"]}>
      <StatusBarComponent backgroundColor={c.backgroundAlt} />
      {screen}

      <SaveThemeModal
        visible={nameDialog !== null}
        mode={nameDialog?.mode}
        initialName={
          nameDialog?.mode === SAVE_MODES.rename
            ? nameDialog.theme.name
            : loadedTheme?.name ?? suggestedName(STRINGS.suggested_theme_name, savedThemes)
        }
        canOverwrite={Boolean(loadedTheme)}
        onSave={onNamed}
        onClose={() => setNameDialog(null)}
      />

      <ColorPickerModal
        visible={picking !== null}
        title={picking ? STRINGS[COLOR_FIELDS[picking].labelKey] : ""}
        initialColor={picking ? shownColor(picking) : undefined}
        automatic={picking ? draft[picking] === null : false}
        onAutomatic={
          picking && COLOR_FIELDS[picking].automatic ? () => update({ [picking]: null }) : null
        }
        onSelect={(hex) => update({ [picking]: hex })}
        onClose={() => setPicking(null)}
      />
    </SafeArea>
  );
};

ThemeBuilder.propTypes = {
  navigation: PropTypes.shape({
    goBack: PropTypes.func.isRequired,
    setOptions: PropTypes.func,
  }).isRequired,
  route: PropTypes.shape({
    params: PropTypes.shape({
      start: PropTypes.oneOf(["new"]),
      /** A saved theme's id, opened on its review. */
      edit: PropTypes.string,
      /** One of our themes' record id, opened on its picture. */
      builtIn: PropTypes.string,
    }),
  }),
};

export default ThemeBuilder;
