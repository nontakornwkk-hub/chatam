import type { MenuData } from './api';

/** ดูจากชื่อหมวด "ขนม" มีคำว่า "นม" อยู่ข้างในจึงต้องตัดออกก่อน */
export const isDrink = (category: string | undefined) => /เครื่องดื่ม|ชา|กาแฟ|นม|โกโก้|ปั่น/.test((category ?? '').replaceAll('ขนม', ''));

/** รหัสเมนูที่นับเป็นแก้ว */
export function drinkIds({ categories, products }: Pick<MenuData, 'categories' | 'products'>): Set<string> {
  const drinks = new Set(categories.filter((c) => isDrink(c.name)).map((c) => c.id));
  return new Set(products.filter((p) => drinks.has(p.categoryId)).map((p) => p.id));
}
