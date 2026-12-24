import type { Catalog, Product } from '../domain/api';
import { MenuArt } from './MenuArt';
import { isDrink } from './pastel';

type Props = { catalog: Catalog; product: Product; className?: string };

/** รูปบนการ์ดสินค้า พื้นสีมาจากการ์ด ถ้ายังไม่มีรูปใช้ภาพแก้วหรือกล่องตามหมวด */
export function ProductPhoto({ catalog, product, className = '' }: Props) {
  const dim = product.soldOut ? 'opacity-40 grayscale' : '';
  if (product.imageId) return <img src={`/api/images/${product.imageId}`} alt="" loading="lazy" className={`object-cover ${dim} ${className}`} />;
  return (
    <span className={`grid place-items-center overflow-hidden ${dim} ${className}`}>
      <MenuArt drink={isDrink(catalog.categories.find((c) => c.id === product.categoryId)?.name)} className="h-full max-h-24 min-h-0" />
    </span>
  );
}
