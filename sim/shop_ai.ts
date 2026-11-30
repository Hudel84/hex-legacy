// The AI at the shop (v0.22): the cheapest affordable artifact, then equipment while the backpack has room.
// No neutral creatures and no refresh (the shop sells 4 items, 2 artifacts, 2 consumables, see src/run/shop.ts).
import { run, owner, grantPerk, stashItem, bagFull } from '../src/run/state';
import { artifactPrice, perkById } from '../src/run/perks';
import { ITEM_PRICE, ITEMS } from '../src/run/items';
import { rollShop, itemRank } from '../src/run/shop';
import type { Rng } from '../src/run/rng';

export function aiShop(pick: Rng, floor: number): void {
  const r = run();
  const stock = rollShop(pick, floor, owner());
  const arts = stock.arts.filter((a): a is string => !!a).map(perkById).sort((a, b) => artifactPrice(a) - artifactPrice(b));
  const art = arts[0];
  if (art && r.gold >= artifactPrice(art)) { r.gold -= artifactPrice(art); grantPerk(art.id); }
  // best items first, at most two per visit (as before)
  const items = stock.items.filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => itemRank(b) - itemRank(a));
  let bought = 0;
  for (const it of items) {
    if (bought >= 2 || bagFull()) break;
    const cost = ITEM_PRICE[ITEMS[it.id].rarity];
    if (r.gold < cost) continue;
    r.gold -= cost; stashItem(it); bought++;
  }
}
