'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getPref, setPref, useCustomers, useOrders } from '@/lib/client';
import { daysFromToday, fmtDate, plural, toDateInput, type Order } from '@/lib/domain';
import { useOrderActions } from '@/components/orders-list/actions';
import { Button, Combobox, Drawer, ErrorNote, Field, Input, Kbd, Segmented, Switch, Textarea, toast } from '@/components/ui';

type OrderType = 'customer' | 'stock';
interface Props { open: boolean; onClose: () => void; /** Called with the saved order. Without it the drawer opens the new order so products can be added. */ onSuccess?: (order: Order) => void }

const STOCK_NAME = 'Stock';
const QUICK_DAYS = [7, 14, 30];
const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return toDateInput(d); };
/** Keep digits only; drop a leading country code or trunk zero from Indian mobile numbers. */
const tidyPhone = (v: string) => v.replace(/\D/g, '').slice(0, 15);
const settlePhone = (v: string) => (v.length === 12 && v.startsWith('91') ? v.slice(2) : v.length === 11 && v.startsWith('0') ? v.slice(1) : v);

export default function NewOrderDrawer({ open, onClose, onSuccess }: Props) {
  // Mounted only while open, so every new order starts from a clean form.
  return open ? <NewOrderForm onClose={onClose} onSuccess={onSuccess} /> : null;
}

function NewOrderForm({ onClose, onSuccess }: Omit<Props, 'open'>) {
  const router = useRouter();
  const { data: orders } = useOrders();
  const customers = useCustomers();
  const { setOrder } = useOrderActions();

  const [orderType, setOrderType] = useState<OrderType>(() => (getPref<OrderType>('new-order-type', 'customer') === 'stock' ? 'stock' : 'customer'));
  const [customerName, setCustomerName] = useState(() => (getPref<OrderType>('new-order-type', 'customer') === 'stock' ? STOCK_NAME : ''));
  const [phone, setPhone] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [rateFixed, setRateFixed] = useState(false);
  const [fixedRate, setFixedRate] = useState('');
  const [budget, setBudget] = useState('');
  const [isUrgent, setIsUrgent] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isStock = orderType === 'stock';
  // Focus the name once the drawer has slid in, so its suggestion list opens in the right place.
  useEffect(() => { const t = setTimeout(() => document.getElementById('new-order-name')?.focus(), 240); return () => clearTimeout(t); }, []);
  const expectedId = useMemo(() => {
    if (!orders) return null;
    const max = orders.reduce((m, o) => { const n = parseInt((o.orderId || '').replace('ORD-', ''), 10); return Number.isNaN(n) ? m : Math.max(m, n); }, 0);
    return `ORD-${String(max + 1).padStart(3, '0')}`;
  }, [orders]);
  const options = useMemo(() => customers.map(c => ({
    value: c.name, keywords: c.phone,
    hint: [c.phone, plural(c.orders, 'past order')].filter(Boolean).join(' · '),
  })), [customers]);
  const known = useMemo(() => customers.find(c => c.name.toLowerCase() === customerName.trim().toLowerCase()), [customers, customerName]);

  const changeType = (t: OrderType) => {
    setOrderType(t);
    if (t === 'stock') { if (!customerName.trim()) setCustomerName(STOCK_NAME); }
    else if (customerName.trim() === STOCK_NAME) setCustomerName('');
  };

  const nameError = !customerName.trim() ? (isStock ? 'Give the stock order a name.' : 'Enter the customer name.') : null;
  const phoneError = !isStock && phone && phone.length < 10 ? 'A phone number has at least 10 digits.' : null;
  const rateError = rateFixed && fixedRate && !(parseFloat(fixedRate) > 0) ? 'Enter the rate per gram.' : null;
  const budgetError = !isStock && budget && !(parseFloat(budget) >= 0) ? 'Enter an amount in rupees.' : null;
  const daysAway = daysFromToday(deliveryDate);

  async function submit() {
    setTried(true); setError(null);
    if (saving || nameError || phoneError || rateError || budgetError) return;
    setSaving(true);
    try {
      // Same fields the order form has always sent. The server gives the order its number and status.
      const body: Record<string, unknown> = {
        customerName: customerName.trim(), orderType, isUrgent,
        goldRate: { isFixed: rateFixed, ...(rateFixed && fixedRate ? { fixedRate: parseFloat(fixedRate) } : {}) },
      };
      if (!isStock && phone) body.phoneNumber = settlePhone(phone);
      if (!isStock && budget) body.targetBudget = parseFloat(budget);
      if (deliveryDate) body.deliveryDate = deliveryDate;
      if (remarks.trim()) body.remarks = remarks.trim();

      const created = await api<Order>('/api/orders', { method: 'POST', body });
      setOrder(created);
      setPref('new-order-type', orderType);
      toast.success(`${created.orderId} created — add its products`);
      if (onSuccess) { onSuccess(created); onClose(); } else router.push(`/orders/${created._id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The order could not be saved. Please try again.');
      setSaving(false);
    }
  }

  return (
    <Drawer open onClose={onClose} onSubmit={submit} width="sm" title="New order"
      subtitle={expectedId ? <>Expected number <span className="code font-semibold text-ink-2">{expectedId}</span></> : 'The order number is given when you save'}
      footer={<>
        <span className="mr-auto hidden items-center gap-1 text-xs text-ink-3 sm:flex"><Kbd>⌘</Kbd><Kbd>↵</Kbd> to save</span>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" loading={saving}>Create and add products</Button>
      </>}>
      <div className="space-y-4">
        <div>
          <p className="label">Order type</p>
          <Segmented<OrderType> className="flex w-full [&>button]:flex-1 [&>button]:justify-center" value={orderType} onChange={changeType}
            options={[{ value: 'customer', label: 'Customer order' }, { value: 'stock', label: 'Stock order' }]} />
        </div>

        {isStock ? (
          <Field label="Name" required error={tried && nameError} hint="Stock orders are saved under this name. No phone or budget is needed.">
            <Input id="new-order-name" value={customerName} onChange={e => setCustomerName(e.target.value)} invalid={tried && !!nameError} placeholder={STOCK_NAME} />
          </Field>
        ) : (
          <>
            <Field label="Customer name" required error={tried && nameError}
              hint={known ? `Returning customer · ${plural(known.orders, 'past order')}, last on ${fmtDate(known.lastOrderAt)}` : customers.length ? 'Start typing to pick a past customer; the phone fills in.' : undefined}>
              <Combobox id="new-order-name" value={customerName} onChange={setCustomerName} options={options} invalid={tried && !!nameError} placeholder="Full name"
                onPick={o => { const c = customers.find(x => x.name === o.value); if (c?.phone) setPhone(tidyPhone(c.phone)); }} />
            </Field>
            <Field label="Phone" error={phoneError && (tried || phone.length >= 6) ? phoneError : undefined}>
              <Input type="tel" inputMode="numeric" autoComplete="off" className="num" value={phone} invalid={tried && !!phoneError} placeholder="98765 43210"
                onChange={e => setPhone(tidyPhone(e.target.value))} onBlur={() => setPhone(settlePhone(phone))} />
            </Field>
          </>
        )}

        <Field label="Delivery date"
          hint={daysAway == null ? undefined : daysAway < 0 ? <span className="text-warn">This date is in the past.</span> : daysAway === 0 ? 'Due today' : `${plural(daysAway, 'day')} from today`}>
          <Input type="date" className="num" value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} />
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {QUICK_DAYS.map(n => (
              <Button key={n} size="sm" variant={deliveryDate === inDays(n) ? 'soft' : 'secondary'} onClick={() => setDeliveryDate(inDays(n))} title={fmtDate(inDays(n))}>+{n} days</Button>
            ))}
            {deliveryDate && <Button size="sm" variant="ghost" onClick={() => setDeliveryDate('')}>Clear</Button>}
          </span>
        </Field>

        <div className="rounded-md border border-line p-3">
          <Switch checked={rateFixed} onChange={setRateFixed} label="Gold rate is fixed for this order" />
          {rateFixed && (
            <Field className="mt-3" label="Fixed rate" error={tried && rateError} hint="Per gram. Leave empty to fill it in later.">
              <Input type="number" inputMode="decimal" min={0} step="0.01" className="num" prefix="₹" suffix="/ g" value={fixedRate} invalid={tried && !!rateError} autoFocus
                onChange={e => setFixedRate(e.target.value)} placeholder="0.00" />
            </Field>
          )}
        </div>

        {!isStock && (
          <Field label="Target budget" error={tried && budgetError}>
            <Input type="number" inputMode="numeric" min={0} className="num" prefix="₹" value={budget} invalid={tried && !!budgetError} onChange={e => setBudget(e.target.value)} placeholder="e.g. 50000" />
          </Field>
        )}

        <div className="rounded-md border border-line p-3">
          <Switch checked={isUrgent} onChange={setIsUrgent} label="Urgent" />
          <p className="mt-1 text-xs text-ink-3">Urgent orders are flagged in the list and on the board.</p>
        </div>

        <Field label="Remarks">
          <Textarea value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Any special instructions" />
        </Field>

        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
    </Drawer>
  );
}
