import { Suspense } from 'react';
import LedgerView from '@/components/ledger/LedgerView';

export default function LedgerPage() {
  return <Suspense><LedgerView /></Suspense>;
}
