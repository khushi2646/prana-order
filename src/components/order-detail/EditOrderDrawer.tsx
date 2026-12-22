'use client';
import { useState } from 'react';
import { useCustomers } from '@/lib/client';
import { toDateInput, type Order } from '@/lib/domain';
import { Button, Combobox, Drawer, Field, Input, Segmented, Switch, Textarea, toast } from '@/components/ui';
import { patchOrder } from './actions';
import { FieldGroup } from './FieldGroup';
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

  return (
    <Drawer open onClose={onClose} title="Edit order details" subtitle={order.orderId} onSubmit={save}
      footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" loading={saving}>Save changes</Button></>}>
      <div className="space-y-4">
        <FieldGroup label="Order type">
          <Segmented value={f.orderType} onChange={v => set('orderType', v)} options={[{ value: 'customer', label: 'Customer' }, { value: 'stock', label: 'Stock' }]} />
        </FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Customer name" required error={nameError}>
            <Combobox autoFocus value={f.customerName} onChange={v => set('customerName', v)} invalid={!!nameError}
              options={customers.map(c => ({ value: c.name, hint: c.phone, keywords: c.phone }))}
              onPick={o => { const c = customers.find(x => x.name === o.value); if (c?.phone && !f.phoneNumber.trim()) set('phoneNumber', c.phone); }} />
          </Field>
          <Field label="Phone"><Input type="tel" inputMode="tel" value={f.phoneNumber} onChange={e => set('phoneNumber', e.target.value)} /></Field>
        </div>
        <FieldGroup label="Delivery date">
          <Input type="date" className="num" value={f.deliveryDate} onChange={e => set('deliveryDate', e.target.value)} />
          <div className="mt-1.5 flex flex-wrap gap-1">
            {QUICK_DATES.map(q => <Button key={q.label} size="xs" onClick={() => set('deliveryDate', addDays(q.days))}>{q.label}</Button>)}
            {f.deliveryDate && <Button size="xs" variant="ghost" onClick={() => set('deliveryDate', '')}>Clear</Button>}
          </div>
        </FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2">
          <FieldGroup label="Gold rate">
            <Segmented value={f.goldFixed ? 'fixed' : 'open'} onChange={v => set('goldFixed', v === 'fixed')} options={[{ value: 'open', label: 'Not fixed' }, { value: 'fixed', label: 'Fixed' }]} />
            {f.goldFixed && <Input className="mt-1.5" type="number" min={0} step={0.01} inputMode="decimal" prefix="₹" suffix="/g" placeholder="Rate per gram" value={f.fixedRate} onChange={e => set('fixedRate', e.target.value)} />}
          </FieldGroup>
          <Field label="Target budget"><Input type="number" min={0} inputMode="decimal" prefix="₹" placeholder="e.g. 50000" value={f.targetBudget} onChange={e => set('targetBudget', e.target.value)} /></Field>
        </div>
        <Field label="Remarks"><Textarea rows={3} value={f.remarks} onChange={e => set('remarks', e.target.value)} /></Field>
        <Switch checked={f.isUrgent} onChange={v => set('isUrgent', v)} label="Urgent" />
      </div>
    </Drawer>
  );
}
