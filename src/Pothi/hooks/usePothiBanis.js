import { useMemo } from "react";
import { resolveBanis } from "@common/pothi/selectors";
import { useBaniList } from "../../HomeScreen/hooks";

// The bani records of a pothi, in the POTHI'S order and aligned with
// `baniIds`: index i is the pothi's i-th bani, or null for one the database
// cannot name. The page's dividers, the playlist, the player and the bani
// picker all count from this one list.
const usePothiBanis = (baniIds) => {
  const { baniListData } = useBaniList();
  return useMemo(() => {
    const byId = new Map(resolveBanis(baniIds, baniListData).map((b) => [b.id, b]));
    return baniIds.map((id) => byId.get(id) ?? null);
  }, [baniIds, baniListData]);
};

export default usePothiBanis;
