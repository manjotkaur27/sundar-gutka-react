import { useSyncExternalStore } from "react";
import { nanakshahiYearsVersion, subscribeNanakshahiYears } from "./nanakshahiYears";

/**
 * Re-renders the caller whenever a Nanakshahi year is added or corrected, and
 * returns a value that changes each time, for use in memo dependencies.
 */
const useNanakshahiYears = () =>
  useSyncExternalStore(subscribeNanakshahiYears, nanakshahiYearsVersion);

export default useNanakshahiYears;
