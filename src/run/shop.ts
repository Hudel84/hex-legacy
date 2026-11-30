// The shop's goods (v0.22, Ben 30.11.): 4 pieces of equipment, 2 artifacts (clearly more expensive), 2 consumables.
// No neutral creatures any more. "Refresh" rolls new goods and costs more each time (per shop visit).
import type { Rng } from './rng';
import { rollItem, rollConsumable, ITEMS, type ItemInst, type ItemRarity } from './items';
import { offer, type Owner } from './perks';

export const SHOP_ITEMS = 4;
export const SHOP_ARTIFACTS = 2;
export const SHOP_CONSUMABLES = 2;

/** Minimum rarity of the 4 equipment places: two free rolls, one uncommon or better, one rare or better. */
const ITEM_MIN: ItemRarity[] = ['common', 'common', 'uncommon', 'rare'];

export interface ShopStock {
  items: (ItemInst | null)[];   // null = sold
  arts: (string | null)[];
  cons: (string | null)[];
}

export function rollShop(g: Rng, floor: number, o: Owner): ShopStock {
  const items: ItemInst[] = [];
  for (const min of ITEM_MIN) {
    // no two of the same item
    let it = rollItem(g, floor, min);
    for (let k = 0; k < 5 && items.some((x) => x.id === it.id); k++) it = rollItem(g, floor, min);
    items.push(it);
  }
  const arts = offer('artifact', SHOP_ARTIFACTS, o, g).map((p) => p.id);
  const cons = Array.from({ length: SHOP_CONSUMABLES }, () => rollConsumable(g));
  return { items, arts, cons };
}

/** Price of the n-th refresh in this shop (0 = first): 25, 50, 75, … gold (before discounts). */
export const refreshPrice = (n: number): number => 25 * (n + 1);

/** Rarity order for sorting the equipment row. */
export const itemRank = (it: ItemInst): number => ['common', 'uncommon', 'rare', 'epic', 'legendary', 'set'].indexOf(ITEMS[it.id].rarity);
