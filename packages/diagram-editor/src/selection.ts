import type { ItemKey } from "./changes";

/** Boxes and groups can be selected together, an arrow only by itself */
export type Selection = { items: Set<ItemKey>; edgeId: string | null };

export const NOTHING: Selection = { items: new Set(), edgeId: null };

export const selectItems = (keys: Iterable<ItemKey>): Selection => ({
  items: new Set(keys),
  edgeId: null,
});

export const selectEdge = (edgeId: string): Selection => ({
  items: new Set(),
  edgeId,
});
