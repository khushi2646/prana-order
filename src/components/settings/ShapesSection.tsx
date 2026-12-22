'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { api, keys, mutate, refresh, useCustomShapes, useGauge, useLedger } from '@/lib/client';
import { BASE_SHAPES } from '@/lib/catalog';
import { fmtNum, plural } from '@/lib/domain';
import { Button, Card, IconButton, Input, confirm, toast } from '@/components/kit';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SectionHead } from './sections';

type Shapes = { shapes: string[] };
type Kind = 'base' | 'custom' | 'used';
const up = (s?: string) => (s || '').toUpperCase().trim();
const KIND: Record<Kind, string> = { base: 'Built in', custom: 'Added by you', used: 'In use, not on the list' };

export function ShapesSection() {
  const { shapes } = useCustomShapes();
  const { data: gauge } = useGauge();
  const { data: ledger, stockList } = useLedger();
  const [name, setName] = useState('');
  const custom = useMemo(() => [...new Set(shapes.map(up))].filter(s => s && !BASE_SHAPES.includes(s)).sort(), [shapes]);

  const rows = useMemo(() => {
    const sizes = new Map<string, number>(), entries = new Map<string, number>(), pcs = new Map<string, number>();
    for (const e of gauge ?? []) sizes.set(up(e.shape), (sizes.get(up(e.shape)) ?? 0) + 1);
    for (const e of ledger?.entries ?? []) entries.set(up(e.shape), (entries.get(up(e.shape)) ?? 0) + 1);
    for (const g of stockList) pcs.set(up(g.shape), (pcs.get(up(g.shape)) ?? 0) + g.netPcs);
    const used = [...new Set([...sizes.keys(), ...entries.keys()])].filter(s => s && !BASE_SHAPES.includes(s) && !custom.includes(s)).sort();
    const row = (shape: string, kind: Kind) => ({ shape, kind, sizes: sizes.get(shape) ?? 0, entries: entries.get(shape) ?? 0, pcs: pcs.get(shape) ?? 0 });
    return [...custom.map(s => row(s, 'custom')), ...used.map(s => row(s, 'used')), ...BASE_SHAPES.map(s => row(s, 'base'))];
  }, [gauge, ledger, stockList, custom]);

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
    const r = rows.find(x => x.shape === shape);
    const used = [r?.sizes && plural(r.sizes, 'gauge size'), r?.entries && plural(r.entries, 'ledger entry', 'ledger entries')].filter(Boolean).join(' and ');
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

  const num = (n: number) => (n ? <span className="text-ink">{fmtNum(n)}</span> : <span className="text-ink-3/50">—</span>);
  return (
    <div className="max-w-3xl">
      <SectionHead title="Diamond shapes"
        action={
          <form className="flex w-full items-center gap-2 sm:w-auto" onSubmit={e => { e.preventDefault(); void add(); }}>
            <Input className="min-w-0 flex-1 sm:w-56 sm:flex-none" value={name} onChange={e => setName(e.target.value.toUpperCase())} placeholder="New shape, e.g. KITE" aria-label="New shape" />
            <Button type="submit" variant="primary" icon={<Plus className="h-4 w-4" />} disabled={!name.trim()}>Add shape</Button>
          </form>
        }>
        The shapes offered wherever a stone is entered: products, the ledger and the gauge. {plural(BASE_SHAPES.length, 'shape')} are built in{custom.length ? `, ${custom.length} added by you` : ''}.
      </SectionHead>

      <Card pad={false} className="overflow-hidden">
        <Table className="min-w-[460px]">
          <TableHeader>
            <TableRow className="hover:bg-transparent [&>th]:h-9 [&>th]:px-3 [&>th]:text-xs [&>th]:font-medium [&>th]:text-muted-foreground">
              <TableHead className="pl-4!">Shape</TableHead><TableHead className="text-right">Gauge sizes</TableHead><TableHead className="text-right">Ledger entries</TableHead><TableHead className="text-right">In stock</TableHead><TableHead>Source</TableHead><TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(r => (
              <TableRow key={r.shape} className="group [&>td]:h-9 [&>td]:px-3 [&>td]:py-0">
                <TableCell className="pl-4! font-medium text-foreground">
                  {r.sizes ? <Link href={r.shape === 'ROUND' ? '/gauge' : `/gauge?tab=fancy&shape=${encodeURIComponent(r.shape)}`} className="hover:underline" title="Open in the gauge">{r.shape}</Link> : r.shape}
                </TableCell>
                <TableCell className="num text-right">{num(r.sizes)}</TableCell>
                <TableCell className="num text-right">{num(r.entries)}</TableCell>
                <TableCell className="num text-right">{r.pcs ? <span className={r.pcs < 0 ? 'text-danger' : 'text-foreground'}>{fmtNum(r.pcs)} <span className="text-xs text-muted-foreground">pcs</span></span> : <span className="text-muted-foreground/50">—</span>}</TableCell>
                <TableCell className={cn('text-xs', r.kind === 'custom' ? 'font-medium text-foreground' : 'text-muted-foreground')}>{KIND[r.kind]}</TableCell>
                <TableCell className="px-1.5! text-right">
                  {r.kind === 'custom' && <IconButton label={`Remove ${r.shape}`} variant="danger-ghost" size="xs" className="md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" onClick={() => void remove(r.shape)}><Trash2 className="size-3.5" /></IconButton>}
                  {r.kind === 'used' && <IconButton label={`Add ${r.shape} to the list`} size="xs" onClick={() => void add(r.shape)}><Plus className="size-3.5" /></IconButton>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      <p className="mt-2 text-xs text-ink-3">Typing a new shape in any shape box also adds it here. Removing a shape only takes it off the list of choices; gauge sizes and ledger entries that use it are kept.</p>
    </div>
  );
}
