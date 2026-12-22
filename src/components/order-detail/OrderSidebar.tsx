'use client';
import { useState, type ReactNode } from 'react';
import { MessageCircle, Pencil } from 'lucide-react';
import { cn } from '@/lib/cn';
import { MAX_ORDER_FOLLOWUPS, fmtDateShort, fmtDateTime, fmtINR, isOrderClosed, relDay, timeAgo, toDateInput, todayInput, waLink, type Order } from '@/lib/domain';
import { Button, Card, Input, Kbd, Segmented, Switch, Textarea, toast } from '@/components/kit';
import { DueLabel } from '@/components/domain';
import { addFollowUp, patchOrder } from './actions';
import { QUICK_DATES } from './lib';
import { PanelHead } from './panel';

const addDays = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return toDateInput(d); };

// ── Click-to-edit row ─────────────────────────────────────────────────────────

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 px-4">
      <span className="w-[72px] shrink-0 pt-[7px] text-xs text-ink-3">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
/** What a field looks like at rest: click (or Enter) to edit. */
function Display({ onEdit, empty, children, after }: { onEdit: () => void; empty?: string; children?: ReactNode; after?: ReactNode }) {
  return (
    <div className="flex items-start gap-1">
      <button type="button" onClick={onEdit} title="Click to edit"
        className="group -ml-2 flex min-h-8 min-w-0 flex-1 items-start gap-1.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-sunken">
        <span className={cn('min-w-0 flex-1 whitespace-pre-wrap break-words', children ? 'text-ink' : 'text-ink-3')}>{children || empty}</span>
        <Pencil className="mt-1 h-3 w-3 shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
      </button>
      {after}
    </div>
  );
}

function TextField({ label, value, empty, onSave, type = 'text', multiline, prefix, required, display, after, inputMode }:
  { label: string; value: string; empty: string; onSave: (v: string) => void; type?: string; multiline?: boolean; prefix?: ReactNode; required?: boolean; display?: ReactNode; after?: ReactNode; inputMode?: 'text' | 'tel' | 'decimal' }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => { if (draft == null) return; const v = draft.trim(); setDraft(null); if (v !== value && !(required && !v)) onSave(v); };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); setDraft(null); }
    else if (e.key === 'Enter' && !(multiline && e.shiftKey)) { e.preventDefault(); commit(); }
  };
  return (
    <Row label={label}>
      {draft == null ? <Display onEdit={() => setDraft(value)} empty={empty} after={after}>{value ? display ?? value : null}</Display>
        : multiline ? <Textarea autoFocus rows={3} className="my-0.5" value={draft} onChange={e => setDraft(e.target.value)} onBlur={commit} onKeyDown={keys} placeholder={empty} />
          : <Input autoFocus size="sm" className="my-0.5" type={type} inputMode={inputMode} prefix={prefix} value={draft} onChange={e => setDraft(e.target.value)} onBlur={commit} onKeyDown={keys} placeholder={empty} onFocus={e => e.currentTarget.select()} />}
    </Row>
  );
}

function DeliveryField({ order }: { order: Order }) {
  const [editing, setEditing] = useState(false);
  const value = toDateInput(order.deliveryDate);
  const save = (v: string) => { setEditing(false); if (v !== value) void patchOrder(order, { deliveryDate: v || null }); };
  return (
    <Row label="Delivery">
      {!editing ? <Display onEdit={() => setEditing(true)} empty="Set a delivery date">{order.deliveryDate ? <DueLabel order={order} /> : null}</Display> : (
        <div className="my-0.5" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setEditing(false); } }}>
          <Input autoFocus size="sm" type="date" className="num" defaultValue={value} onBlur={e => save(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); save(e.currentTarget.value); } }} />
          <div className="mt-1.5 flex flex-wrap gap-1">
            {QUICK_DATES.map(q => <Button key={q.label} size="xs" onMouseDown={e => e.preventDefault()} onClick={() => save(addDays(q.days))}>{q.label}</Button>)}
            {value && <Button size="xs" variant="ghost" onMouseDown={e => e.preventDefault()} onClick={() => save('')}>Clear</Button>}
          </div>
        </div>
      )}
    </Row>
  );
}

function GoldRateField({ order }: { order: Order }) {
  const [draft, setDraft] = useState<{ fixed: boolean; rate: string } | null>(null);
  const fixed = !!order.goldRate?.isFixed, rate = order.goldRate?.fixedRate;
  const save = () => {
    if (!draft) return;
    const r = parseFloat(draft.rate);
    void patchOrder(order, { goldRate: { isFixed: draft.fixed, ...(draft.fixed && Number.isFinite(r) ? { fixedRate: r } : {}) } });
    setDraft(null);
  };
  return (
    <Row label="Gold rate">
      {!draft ? <Display onEdit={() => setDraft({ fixed, rate: rate != null ? String(rate) : '' })} empty="Not fixed">{fixed ? <span className="num">Fixed · {rate != null ? `${fmtINR(rate)}/g` : 'rate not entered'}</span> : order.goldRate ? 'Not fixed' : null}</Display> : (
        <div className="my-0.5 space-y-1.5" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setDraft(null); } else if (e.key === 'Enter') { e.preventDefault(); save(); } }}>
          <Segmented size="sm" value={draft.fixed ? 'fixed' : 'open'} onChange={v => setDraft({ ...draft, fixed: v === 'fixed' })} options={[{ value: 'open', label: 'Not fixed' }, { value: 'fixed', label: 'Fixed' }]} />
          {draft.fixed && <Input autoFocus size="sm" type="number" min={0} step={0.01} inputMode="decimal" prefix="₹" suffix="/g" placeholder="Rate per gram" value={draft.rate} onChange={e => setDraft({ ...draft, rate: e.target.value })} />}
          <div className="flex gap-1.5"><Button size="xs" variant="primary" onClick={save}>Save</Button><Button size="xs" variant="ghost" onClick={() => setDraft(null)}>Cancel</Button></div>
        </div>
      )}
    </Row>
  );
}

export function OrderDetailsCard({ order, onEditAll }: { order: Order; onEditAll: () => void }) {
  const wa = waLink(order.phoneNumber);
  return (
    <Card pad={false}>
      <PanelHead title="Details">
        <Button size="sm" variant="ghost" onClick={onEditAll} title="Edit every field in one form (E)">Edit<Kbd className="ml-0.5 max-lg:hidden">E</Kbd></Button>
      </PanelHead>
      <div className="py-2">
        <TextField label="Customer" value={order.customerName} empty="Customer name" required onSave={v => { void patchOrder(order, { customerName: v }); }} />
        <TextField label="Phone" value={order.phoneNumber ?? ''} empty="Add a phone number" type="tel" inputMode="tel" onSave={v => { void patchOrder(order, { phoneNumber: v }); }}
          display={<span className="num">{order.phoneNumber}</span>}
          after={wa ? <a href={wa} target="_blank" rel="noreferrer" title="Chat on WhatsApp" aria-label="Chat on WhatsApp" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ok transition-colors hover:bg-sunken"><MessageCircle className="h-4 w-4" /></a> : undefined} />
        <Row label="Type">
          <div className="flex h-8 items-center">
            <Segmented size="sm" value={order.orderType} onChange={v => { if (v !== order.orderType) void patchOrder(order, { orderType: v }); }} options={[{ value: 'customer', label: 'Customer' }, { value: 'stock', label: 'Stock' }]} />
          </div>
        </Row>
        <DeliveryField order={order} />
        <GoldRateField order={order} />
        <TextField label="Budget" value={order.targetBudget != null ? String(order.targetBudget) : ''} empty="Add a target budget" type="number" inputMode="decimal" prefix="₹"
          display={<span className="num">{fmtINR(order.targetBudget)}</span>}
          onSave={v => { const n = parseFloat(v); void patchOrder(order, { targetBudget: v && Number.isFinite(n) ? n : null }); }} />
        <TextField label="Remarks" value={order.remarks ?? ''} empty="Add remarks" multiline onSave={v => { void patchOrder(order, { remarks: v || null }); }} />
        <Row label="Urgent">
          <div className="flex h-8 items-center"><Switch checked={order.isUrgent} onChange={v => { void patchOrder(order, { isUrgent: v }); }} label={<span className="sr-only">Urgent</span>} /></div>
        </Row>
      </div>
    </Card>
  );
}

// ── Follow-ups ────────────────────────────────────────────────────────────────

export function FollowUpsCard({ order }: { order: Order }) {
  const list = order.followUps ?? [];
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(todayInput);
  const [busy, setBusy] = useState(false);
  const full = list.length >= MAX_ORDER_FOLLOWUPS;
  const add = async () => {
    const text = notes.trim(); if (!text || busy) return;
    setBusy(true);
    const ok = await addFollowUp(order, text, date && date !== todayInput() ? date : undefined);
    setBusy(false);
    if (ok) { setNotes(''); setDate(todayInput()); toast.success('Follow-up added'); }
  };
  return (
    <Card pad={false}>
      <PanelHead title="Follow-ups" note={`${list.length} of ${MAX_ORDER_FOLLOWUPS}`} />
      <div className="px-4 py-3">
        {list.length === 0 ? <p className="text-sm text-ink-3">No follow-ups yet. Note each call or message with the customer here.</p> : (
          <ol className="relative space-y-3 before:absolute before:bottom-2 before:left-[3px] before:top-2 before:w-px before:bg-line">
            {list.map((fu, i) => (
              <li key={i} className="relative pl-4">
                <span className="absolute left-0 top-[6px] h-[7px] w-[7px] rounded-full bg-ink ring-2 ring-surface" />
                <p className="text-xs text-ink-3"><span className="num font-medium text-ink-2">{fmtDateShort(fu.date)}</span> · {relDay(fu.date)}</p>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-ink">{fu.notes}</p>
              </li>
            ))}
          </ol>
        )}
        {full ? <p className="mt-3 text-xs text-ink-3">The maximum of {MAX_ORDER_FOLLOWUPS} follow-ups has been reached.</p> : (
          <form className="mt-3 space-y-1.5" onSubmit={e => { e.preventDefault(); void add(); }}>
            <Input size="sm" placeholder="What was discussed?" value={notes} onChange={e => setNotes(e.target.value)} aria-label="Follow-up notes" />
            <div className="flex gap-1.5">
              <Input size="sm" type="date" className="num flex-1" value={date} max={todayInput()} onChange={e => setDate(e.target.value)} aria-label="Follow-up date" />
              <Button size="sm" type="submit" loading={busy} disabled={!notes.trim()}>Add</Button>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}

// ── Activity ──────────────────────────────────────────────────────────────────

export function ActivityCard({ order }: { order: Order }) {
  const rows: [string, string | undefined][] = [
    ...(isOrderClosed(order) && order.closedAt ? [['Closed', order.closedAt] as [string, string]] : []),
    ['Last updated', order.updatedAt || order.createdAt],
    ['Created', order.createdAt],
  ];
  return (
    <Card pad={false}>
      <PanelHead title="Activity" />
      <ol className="relative mx-4 my-3 space-y-2.5 before:absolute before:bottom-1.5 before:left-[3px] before:top-1.5 before:w-px before:bg-line">
        {rows.map(([label, when]) => (
          <li key={label} className="relative flex items-baseline justify-between gap-3 pl-4 text-sm">
            <span className="absolute left-0 top-[6px] h-[7px] w-[7px] rounded-full bg-line-strong ring-2 ring-surface" />
            <span className="text-ink-2">{label}</span>
            <span className="num text-right text-xs text-ink-3" title={timeAgo(when)}>{fmtDateTime(when)} · {timeAgo(when)}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
