'use client';
import { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { api, keys, mutate, refresh, useCustomShapes, useGauge, useLedger } from '@/lib/client';
import { BASE_SHAPES } from '@/lib/catalog';
import { plural } from '@/lib/domain';
import { Button, Card, Input, SectionTitle, confirm, toast } from '@/components/ui';

type Shapes = { shapes: string[] };
const up = (s?: string) => (s || '').toUpperCase().trim();

export function ShapesSection() {
  const { shapes } = useCustomShapes();
  const { data: gauge } = useGauge();
  const { data: ledger } = useLedger();
  const [name, setName] = useState('');
  const custom = useMemo(() => [...new Set(shapes.map(up))].filter(s => s && !BASE_SHAPES.includes(s)).sort(), [shapes]);

  const put = (list: string[]) => mutate<Shapes>(keys.shapes, { shapes: list }, { revalidate: false });

  const add = async (raw = name) => {
    const shape = up(raw);
    if (!shape) return;
    if (BASE_SHAPES.includes(shape) || custom.includes(shape)) { toast.info(`${shape} is already in the list`); setName(''); return; }
    setName('');
    void put([...shapes, shape]);
    try { const res = await api<Shapes>(keys.shapes, { method: 'POST', body: { shape } }); void put(res.shapes); toast.success(`${shape} added`); }
    catch (e) { void refresh(keys.shapes); toast.error(e); }
  };

  const remove = async (shape: string) => {
    const inGauge = (gauge ?? []).filter(e => up(e.shape) === shape).length;
    const inLedger = (ledger?.entries ?? []).filter(e => up(e.shape) === shape).length;
    const used = [inGauge && plural(inGauge, 'gauge size'), inLedger && plural(inLedger, 'ledger entry', 'ledger entries')].filter(Boolean).join(' and ');
    const ok = await confirm({
      title: `Remove ${shape}?`, danger: true, confirmLabel: 'Remove shape',
      message: used ? `It is used by ${used}. Those stay exactly as they are; the shape just stops being offered in the shape list.` : 'It will no longer be offered when choosing a shape. Nothing else changes.',
    });
    if (!ok) return;
    void put(shapes.filter(s => up(s) !== shape));
    try {
      const res = await api<Shapes>(keys.shapes, { method: 'DELETE', body: { shape } });
      void put(res.shapes);
      toast.success(`${shape} removed`, { label: 'Undo', onClick: () => void add(shape) });
    } catch (e) { void refresh(keys.shapes); toast.error(e); }
  };

  return (
    <Card>
      <SectionTitle className="mb-0.5">Diamond shapes</SectionTitle>
      <p className="text-sm text-ink-3">The shapes offered wherever a stone is entered: products, the ledger and the gauge.</p>

      <p className="eyebrow mb-1.5 mt-4">Built in</p>
      <div className="flex flex-wrap gap-1.5">
        {BASE_SHAPES.map(s => <span key={s} className="inline-flex h-7 items-center rounded-full bg-sunken px-2.5 text-sm text-ink-2">{s}</span>)}
      </div>

      <p className="eyebrow mb-1.5 mt-4">Added by you <span className="num font-normal normal-case tracking-normal">({custom.length})</span></p>
      {custom.length === 0 ? <p className="text-sm text-ink-3">No extra shapes yet. Add one below, or type a new shape in any shape box.</p> : (
        <div className="flex flex-wrap gap-1.5">
          {custom.map(s => (
            <span key={s} className="inline-flex h-7 items-center gap-0.5 rounded-full border border-line-strong bg-surface pl-2.5 pr-1 text-sm font-medium text-ink">
              {s}
              <button type="button" title={`Remove ${s}`} aria-label={`Remove ${s}`} onClick={() => void remove(s)} className="flex h-5 w-5 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-danger-soft hover:text-danger"><X className="h-3 w-3" /></button>
            </span>
          ))}
        </div>
      )}

      <form className="mt-4 flex items-center gap-2" onSubmit={e => { e.preventDefault(); void add(); }}>
        <Input size="sm" className="min-w-0 flex-1 sm:max-w-xs" value={name} onChange={e => setName(e.target.value.toUpperCase())} placeholder="New shape, e.g. KITE" aria-label="New shape" />
        <Button type="submit" size="sm" variant="soft" icon={<Plus className="h-3.5 w-3.5" />} disabled={!name.trim()}>Add shape</Button>
      </form>
    </Card>
  );
}
