'use client';
import { useState } from 'react';
import { useCustomers } from '@/lib/client';
import { cn } from '@/lib/cn';
import { fmtDate, fmtINR, toDateInput, type Order } from '@/lib/domain';
import { Button, Chip, Combobox, Drawer, Field, Input, Kbd, Segmented, Switch, Textarea, toast } from '@/components/kit';
import { dueText } from '@/components/domain';
import { patchOrder } from './actions';
import { QUICK_DATES } from './lib';

const addDays = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return toDateInput(d); };

/** Every order field in one form (the side card edits them one at a time). */
export function EditOrderDrawer({ open, order, onClose }: { open: boolean; order: Order; onClose: () => void }) {
  if (!open) return null;
  return <Form order={order} onClose={onClose} />;
}

function Form({ order, onClose }: { order: Order; onClose: () => void }) {
  const customers = useCustomers();
  const [f, setF] = useState({
    orderType: order.orderType, customerName: order.customerName, phoneNumber: order.phoneNumber ?? '',
    goldFixed: !!order.goldRate?.isFixed, fixedRate: order.goldRate?.fixedRate != null ? String(order.goldRate.fixedRate) : '',
    targetBudget: order.targetBudget != null ? String(order.targetBudget) : '', deliveryDate: toDateInput(order.deliveryDate),
    isUrgent: order.isUrgent, remarks: order.remarks ?? '',
  });
  const [initial] = useState(() => JSON.stringify(f));
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(p => ({ ...p, [k]: v }));
  const nameError = tried && !f.customerName.trim() ? 'Enter the customer name' : undefined;

  const save = async () => {
    setTried(true);
    if (!f.customerName.trim() || saving) return;
    const rate = parseFloat(f.fixedRate), budget = parseFloat(f.targetBudget);
    setSaving(true);
    const fresh = await patchOrder(order, {
      orderType: f.orderType, customerName: f.customerName.trim(), phoneNumber: f.phoneNumber.trim(), isUrgent: f.isUrgent,
      goldRate: { isFixed: f.goldFixed, ...(f.goldFixed && Number.isFinite(rate) ? { fixedRate: rate } : {}) },
      targetBudget: f.targetBudget && Number.isFinite(budget) ? budget : null,
      deliveryDate: f.deliveryDate || null, remarks: f.remarks.trim() || null,
    });
    setSaving(false);
    if (fresh) { toast.success('Order details saved'); onClose(); }
  };

  const due = dueText(f.deliveryDate);
  const dirty = JSON.stringify(f) !== initial;

  return (
    <Drawer open onClose={onClose} title="Edit order details" subtitle={<><span className="code">{order.orderId}</span> · {order.customerName}</>} onSubmit={save}
      footer={<>
        <span className="mr-auto hidden items-center gap-1 text-xs text-ink-3 sm:flex"><Kbd>⌘</Kbd><Kbd>↵</Kbd> to save</span>
        <Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" loading={saving} disabled={!dirty}>Save changes</Button>
      </>}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <Field group label="Order type">
            <Segmented value={f.orderType} onChange={v => set('orderType', v)} options={[{ value: 'customer', label: 'Customer' }, { value: 'stock', label: 'Stock' }]} />
          </Field>
          <div className="flex h-8 items-center"><Switch checked={f.isUrgent} onChange={v => set('isUrgent', v)} label="Urgent" /></div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Customer name" required error={nameError}>
            <Combobox value={f.customerName} onChange={v => set('customerName', v)} invalid={!!nameError}
              options={customers.map(c => ({ value: c.name, hint: c.phone, keywords: c.phone }))}
              onPick={o => { const c = customers.find(x => x.name === o.value); if (c?.phone && !f.phoneNumber.trim()) set('phoneNumber', c.phone); }} />
          </Field>
          <Field label="Phone"><Input type="tel" inputMode="tel" className="num" placeholder="10 digits" value={f.phoneNumber} onChange={e => set('phoneNumber', e.target.value)} /></Field>
        </div>

        <Field group label="Delivery date"
          hint={!f.deliveryDate ? 'No date: the order shows as “No delivery date”.' : due ? <span className={cn('num', due.late ? 'font-medium text-danger' : due.today ? 'font-medium text-warn' : '')}>{fmtDate(f.deliveryDate)} · {due.text}</span> : undefined}>
          <div className="flex flex-wrap items-center gap-1.5">
            <Input autoFocus type="date" className="num w-44" aria-label="Delivery date" value={f.deliveryDate} onChange={e => set('deliveryDate', e.target.value)} />
            {QUICK_DATES.map(q => <Chip key={q.label} active={f.deliveryDate === addDays(q.days)} onClick={() => set('deliveryDate', addDays(q.days))} className="h-8">{q.label}</Chip>)}
            {f.deliveryDate && <Button variant="ghost" onClick={() => set('deliveryDate', '')}>Clear</Button>}
          </div>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field group label="Gold rate" hint={f.goldFixed ? undefined : 'Priced at the rate on the day.'}>
            <Segmented value={f.goldFixed ? 'fixed' : 'open'} onChange={v => set('goldFixed', v === 'fixed')} options={[{ value: 'open', label: 'Not fixed' }, { value: 'fixed', label: 'Fixed' }]} />
            {f.goldFixed && <Input className="num mt-1.5" type="number" min={0} step={0.01} inputMode="decimal" prefix="₹" suffix="/g" placeholder="Rate per gram" aria-label="Fixed gold rate" value={f.fixedRate} onChange={e => set('fixedRate', e.target.value)} />}
          </Field>
          <Field label="Target budget" hint={Number.isFinite(parseFloat(f.targetBudget)) ? fmtINR(parseFloat(f.targetBudget)) : undefined}>
            <Input className="num" type="number" min={0} inputMode="decimal" prefix="₹" placeholder="e.g. 50000" value={f.targetBudget} onChange={e => set('targetBudget', e.target.value)} />
          </Field>
        </div>

        <Field label="Remarks"><Textarea rows={4} placeholder="Anything the workshop should know about this order" value={f.remarks} onChange={e => set('remarks', e.target.value)} /></Field>
      </div>
    </Drawer>
  );
}
