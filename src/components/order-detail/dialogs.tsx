'use client';
import { useState } from 'react';
import { Copy, MessageCircle, Printer } from 'lucide-react';
import { waLink, type Order, type OrderProduct } from '@/lib/domain';
import { Badge, Button, Checkbox, Modal, Textarea, toast } from '@/components/kit';
import { StageBadge } from '@/components/domain';
import { clip, statusMessage } from './lib';

/** Address of the printable summary; `lines` = positions of the products to include (all live ones when left out). */
export const printHref = (order: Order, lines?: number[]) => `/orders/${order._id}/print${lines ? `?lines=${lines.join(',')}` : ''}`;

/** Choose which products go on the printed summary. */
export function PrintDialog({ open, order, titleOf, onClose }: { open: boolean; order: Order; titleOf: (p: OrderProduct) => string; onClose: () => void }) {
  if (!open) return null;
  return <PrintForm order={order} titleOf={titleOf} onClose={onClose} />;
}
function PrintForm({ order, titleOf, onClose }: { order: Order; titleOf: (p: OrderProduct) => string; onClose: () => void }) {
  const [picked, setPicked] = useState<number[]>(() => order.products.map((p, i) => (p.isCancelled ? -1 : i)).filter(i => i >= 0));
  const all = picked.length === order.products.length;
  const go = () => { window.open(printHref(order, [...picked].sort((a, b) => a - b)), '_blank'); onClose(); };
  return (
    <Modal open onClose={onClose} title="Print summary" width="md"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" autoFocus disabled={!picked.length} icon={<Printer className="h-3.5 w-3.5" />} onClick={go}>Open summary</Button></>}>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm text-ink-3">Choose the products to include.</p>
        <Button size="sm" variant="ghost" onClick={() => setPicked(all ? [] : order.products.map((_, i) => i))}>{all ? 'Clear all' : 'Select all'}</Button>
      </div>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {order.products.map((p, i) => (
          <li key={i} className="flex items-center gap-3 px-3 py-2">
            <Checkbox className="min-w-0 flex-1" checked={picked.includes(i)} onChange={v => setPicked(l => (v ? [...l, i] : l.filter(x => x !== i)))}
              label={<span className="flex min-w-0 items-center gap-2"><span className={p.isVendorProduct ? 'truncate' : 'code truncate font-semibold'}>{p.isVendorProduct ? clip(p.vendorDescription || titleOf(p), 40) : titleOf(p)}</span>{p.isVendorProduct && <Badge tone="violet">Vendor</Badge>}</span>} />
            {p.isCancelled ? <Badge>Cancelled</Badge> : <StageBadge stage={p.stage} />}
          </li>
        ))}
      </ul>
    </Modal>
  );
}

/** A ready-to-send status update for the customer. */
export function ShareStatusDialog({ open, order, titleOf, onClose }: { open: boolean; order: Order; titleOf: (p: OrderProduct) => string; onClose: () => void }) {
  if (!open) return null;
  return <ShareForm order={order} titleOf={titleOf} onClose={onClose} />;
}
function ShareForm({ order, titleOf, onClose }: { order: Order; titleOf: (p: OrderProduct) => string; onClose: () => void }) {
  const [text, setText] = useState(() => statusMessage(order, titleOf));
  const wa = waLink(order.phoneNumber, text);
  const copy = async () => { try { await navigator.clipboard.writeText(text); toast.success('Message copied'); } catch { toast.error('Could not copy. Select the text and copy it by hand.'); } };
  return (
    <Modal open onClose={onClose} title="Status for the customer" width="md"
      footer={<>
        <Button onClick={onClose}>Close</Button>
        <Button variant={wa ? 'secondary' : 'primary'} icon={<Copy className="h-3.5 w-3.5" />} onClick={copy}>Copy message</Button>
        {wa && <a href={wa} target="_blank" rel="noreferrer" onClick={onClose} className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-brand px-3 text-sm font-medium text-brand-on transition-colors hover:bg-brand-strong"><MessageCircle className="h-3.5 w-3.5" />Open WhatsApp</a>}
      </>}>
      <Textarea autoFocus rows={Math.min(14, text.split('\n').length + 2)} value={text} onChange={e => setText(e.target.value)} aria-label="Message" />
      <p className="mt-2 text-xs text-ink-3">{wa ? `Opens a chat with ${order.phoneNumber} with this message filled in. Edit it first if you like.` : 'This order has no phone number, so copy the message and send it yourself.'}</p>
    </Modal>
  );
}
