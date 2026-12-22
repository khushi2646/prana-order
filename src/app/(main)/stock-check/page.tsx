import { Suspense } from 'react';
import StockCheckView from '@/components/stock-check/StockCheckView';

export default function StockCheckPage() {
  return <Suspense><StockCheckView /></Suspense>;
}
