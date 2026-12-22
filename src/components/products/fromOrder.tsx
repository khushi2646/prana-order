'use client';
// "Add to the catalogue from an order": a line on an order that has no catalogue design yet.
// Two kinds of line lead here:
// - a temporary number (T0007): the design gets the next real number, and that number replaces the T-number on the order;
// - an old line whose own code (say P0123) becomes the design number as it is (legacy).
import { useMemo } from 'react';
import { Link2 } from 'lucide-react';
import { api, setOrder, useGauge, useOrder } from '@/lib/client';
import { canonSize, isTempCode, lookupGaugeBySize, type Order, type Product, type StoneLine } from '@/lib/domain';
import type { ProductDraft } from './ProductFields';

export interface OrderLink {
  /** false while the order is still loading: wait before starting the form, so it can be pre-filled */
  ready: boolean;
  temp: boolean;
  orderHref: string;
  /** legacy lines only: the design number is the line's own code */
  lockedNumber?: string;
  initial?: Partial<ProductDraft>;
  note: React.ReactNode;
  /** Point the order line at the saved product. Throws when the line could not be updated. */
  link: (saved: Product) => Promise<void>;
}

export function useOrderLink(fromOrder: string, productCode: string): OrderLink | null {
  const on = !!fromOrder && !!productCode;
  const temp = isTempCode(productCode);
  const { data: order, error } = useOrder(on ? fromOrder : null);
  const { data: gauge } = useGauge();
  const line = order?.products.find(p => p.productCode === productCode);

  // What the order already says about the piece. Gold carat and colour belong to the order, not the design, so they are left out.
  const initial = useMemo<Partial<ProductDraft> | undefined>(() => {
    if (!temp || !line) return undefined;
    const qty = line.quantity || 1;
    const stoneLines: StoneLine[] = (line.stoneLines ?? []).filter(l => l.shape || l.size).map(l => {
      const size = canonSize(l.shape, l.size);
      const count = l.piecesPerUnit ?? (l.totalPieces != null ? Math.round(l.totalPieces / qty) : undefined);
      const hit = lookupGaugeBySize(gauge, l.shape, size);
      return { stoneType: 'Diamond', shape: (l.shape ?? '').toUpperCase(), size, colour: (l.colour || 'WHITE').toUpperCase(), count, totalWeight: hit && count != null ? +(count * hit.caratPerStone).toFixed(3) : undefined, setting: '', remarks: '' };
    });
    return { remarks: line.newProductDescription?.trim() ?? '', stoneLines, status: 'Pending' };
  }, [temp, line, gauge]);

  if (!on) return null;
  const orderName = order?.orderId ?? 'the order';
  const code = <span className="code font-semibold">{productCode}</span>;
  const missing = !!order && !line;
  const note = (
    <p className={`mb-4 flex items-start gap-2 rounded-md px-3 py-2 text-sm ${missing || error ? 'bg-warn-soft text-warn' : 'bg-info-soft text-info'}`}>
      <Link2 className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        {error && !order ? <>The order could not be loaded. The design can still be saved, but {code} will have to be linked from the order page.</>
          : missing ? <>{code} is no longer on {orderName}. The design can still be saved, but it will not be linked to the order.</>
          : temp ? <>Creating the catalogue design for {code} on {orderName}. It gets a real design number, which replaces {code} on the order when you save.</>
          : <>After saving, the order line {code} on {orderName} is linked to this product automatically.</>}
      </span>
    </p>
  );

  return {
    ready: !!order || !!error, temp, orderHref: `/orders/${fromOrder}`, lockedNumber: temp ? undefined : productCode, initial, note,
    link: async saved => {
      const fresh = await api<Order>(`/api/orders/${fromOrder}`);
      const idx = fresh.products.findIndex(p => p.productCode === productCode);
      if (idx === -1) throw new Error(`${productCode} is no longer on the order.`);
      setOrder(await api<Order>(`/api/orders/${fromOrder}/products/${idx}`, {
        method: 'PATCH', body: { productRef: saved._id, isNewProduct: false, ...(temp ? { productCode: saved.designNumber } : {}) },
      }));
    },
  };
}
