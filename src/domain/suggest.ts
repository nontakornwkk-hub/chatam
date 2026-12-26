import type { MenuData } from './api';
import { drinkIds } from './drinks';

const MAX = 6;
type Menu = Pick<MenuData, 'categories' | 'products'> & { bestSellers: string[] };

/** ของที่น่าสั่งคู่กัน มีแต่ของกินแนะนำเครื่องดื่ม มีแต่เครื่องดื่มแนะนำของกิน ขายดีขึ้นก่อน */
export function suggestFor<M extends Menu>(menu: M, inCart: string[]): M['products'] {
  const drinks = drinkIds(menu);
  const [hasDrink, hasFood] = [inCart.some((id) => drinks.has(id)), inCart.some((id) => !drinks.has(id))];
  const rank = (id: string) => { const at = menu.bestSellers.indexOf(id); return at < 0 ? Infinity : at; };
  const left = menu.products.filter((p) => !p.soldOut && !inCart.includes(p.id)).sort((a, b) => (rank(a.id) === rank(b.id) ? 0 : rank(a.id) - rank(b.id)));
  const pair = hasDrink === hasFood ? [] : left.filter((p) => drinks.has(p.id) === hasFood);
  return (pair.length > 0 ? pair : left).slice(0, MAX);
}
