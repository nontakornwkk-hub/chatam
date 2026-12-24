import type { Catalog, Product } from '../domain/api';
import { Icon } from './Icon';

type Props = { catalog: Catalog; product: Product; className?: string };

/** รูปบนการ์ดสินค้า ใช้ทั้งหน้าขายและหน้าจัดการเมนู ถ้ายังไม่มีรูปใช้ไอคอนตามหมวด */
export function ProductPhoto({ catalog, product, className = '' }: Props) {
  const dim = product.soldOut ? 'opacity-40 grayscale' : '';
  if (product.imageId) return <img src={`/api/images/${product.imageId}`} alt="" loading="lazy" className={`aspect-6/5 w-full object-cover ${dim} ${className}`} />;
  const drink = catalog.categories.find((c) => c.id === product.categoryId)?.name.includes('เครื่องดื่ม');
  return (
    <span className={`grid aspect-6/5 w-full place-items-center bg-brand-soft text-brand-press ${dim} ${className}`}>
      <Icon name={drink ? 'drink' : 'menu'} className="size-14" />
    </span>
  );
}
