// Catalogue vocabulary: categories, style codes and size options. Single source of truth
// (previously copy-pasted into four files).

export const CATEGORY_MAP: Record<string, { code: string; styles: { label: string; code: string }[] }> = {
  Ring:               { code: 'RNG', styles: [{ label: 'Solitaire Ring', code: 'SOLR' }, { label: 'Two Stone Ring', code: 'TWOR' }, { label: 'Three Stone Ring', code: 'THRR' }, { label: 'Cocktail Ring', code: 'COKR' }, { label: 'Cocktail Ring with Colourstone', code: 'CSCR' }, { label: 'Fancy Ring', code: 'FANC' }, { label: 'Fancy Band', code: 'FBNR' }, { label: 'Band Ring', code: 'BAND' }, { label: 'Daily Ring', code: 'DALY' }] },
  Earrings:           { code: 'ERG', styles: [{ label: 'Stud', code: 'STUD' }, { label: 'Solitaire', code: 'SOLE' }, { label: 'Two Stone', code: 'TWOE' }, { label: 'Fancy', code: 'FANE' }, { label: 'Cocktail', code: 'COKE' }, { label: 'Colourstone', code: 'COLE' }, { label: 'Halo', code: 'HALE' }, { label: 'Cluster', code: 'CLUE' }, { label: 'Danglers', code: 'DANL' }, { label: 'Drop', code: 'DROP' }, { label: 'Long', code: 'LONG' }, { label: 'Hoops', code: 'HOOP' }, { label: 'Huggies', code: 'HUGG' }, { label: 'Jhumka', code: 'JHUM' }, { label: 'Chandbali', code: 'CHAN' }, { label: 'Ear Cuff', code: 'CUFF' }, { label: 'Ear Jacket', code: 'JACK' }] },
  Pendant:            { code: 'PDT', styles: [{ label: 'Solitaire', code: 'SOLP' }, { label: 'Two Stone', code: 'TWOP' }, { label: 'Fancy', code: 'FANP' }, { label: 'Cocktail', code: 'COKP' }, { label: 'Colourstone', code: 'COLP' }, { label: 'Daily', code: 'DAIL' }] },
  'Pendant Earrings': { code: 'PDE', styles: [{ label: 'Solitaire', code: 'SOPS' }, { label: 'Two Stone', code: 'TWPS' }, { label: 'Fancy', code: 'FNPS' }, { label: 'Cocktail', code: 'COPS' }, { label: 'Colourstone', code: 'CLPS' }, { label: 'Floral', code: 'FLPS' }, { label: 'Halo', code: 'HLPS' }, { label: 'Cluster', code: 'CLST' }] },
  Necklace:           { code: 'NCK', styles: [{ label: 'Choker', code: 'CHKR' }, { label: 'Single Strand Tennis', code: 'SSTN' }, { label: 'Tennis', code: 'TENN' }, { label: 'Lariat', code: 'LART' }, { label: 'Collar', code: 'COLL' }, { label: 'Chain', code: 'CHNK' }, { label: 'Multi-line', code: 'MLNE' }, { label: 'Hasli Collar Choker', code: 'HCCN' }, { label: 'Fancy', code: 'FNNK' }] },
  'Necklace Earrings':{ code: 'NKE', styles: [{ label: 'Necklace Earrings', code: 'NECK' }] },
  Bracelet:           { code: 'BRC', styles: [{ label: 'Tennis', code: 'TENB' }, { label: 'Single Line', code: 'SLBR' }, { label: 'Station', code: 'STBR' }, { label: 'Oval Fancy', code: 'OVFB' }, { label: 'Solitaire Oval', code: 'SOVB' }, { label: 'Daily Oval', code: 'DOVB' }, { label: 'Fancy', code: 'FANB' }, { label: 'Cocktail', code: 'COKB' }, { label: 'Broad', code: 'BRDB' }, { label: 'Delicate', code: 'DELB' }, { label: 'Bangle', code: 'BNGL' }, { label: 'Kada', code: 'KADA' }, { label: 'Charm', code: 'CHRM' }] },
  'Chain Pendant':    { code: 'CHP', styles: [{ label: 'Hanging Pieces', code: 'HNGP' }, { label: 'Attached Pieces', code: 'ATCP' }, { label: 'With Colourstone', code: 'WCOL' }, { label: 'Gold Links', code: 'GLNK' }, { label: 'Station Chain', code: 'STCH' }, { label: 'Lariat', code: 'LART' }, { label: 'Mangalsutra', code: 'MNGL' }] },
};

export const CATEGORIES = Object.keys(CATEGORY_MAP);

export const RING_SIZES = [
  '4','4.5','5','5.5','6','6.5','7','7.5','8','8.5','9','9.5','10','10.5',
  '11','11.5','12','12.5','13','13.5','14','14.5','15','15.5','16','16.5',
  '17','17.5','18','18.5','19','19.5','20','20.5','21','21.5','22','22.5',
  '23','23.5','24','24.5','25',
];
export const BANGLE_SIZES = [
  '1.8 aana','1.9 aana','2.0 aana','2.1 aana','2.2 aana','2.3 aana',
  '2.4 aana','2.5 aana','2.6 aana','2.7 aana','2.8 aana','2.9 aana','2.10 aana',
];
export const NECKLACE_SIZES = [
  '13"','14"','15"','16"','17"','18"','19"','20"',
  '21"','22"','23"','24"','25"','26"','27"','28"','29"','30"',
];

/** Tennis and other loose bracelets are sized in inches: 5.00 to 8.50 in steps of 0.25. */
export const BRACELET_INCH_SIZES = Array.from({ length: 15 }, (_, i) => `${(5 + i * 0.25).toFixed(2)}"`);
/**
 * Bracelets are either stiff or loose (Prana team, Dec 2026). Loose ones — tennis, chain and the like — are sized in inches,
 * 5.00" upwards in steps of 0.25". Stiff ones (bangle, kada, ovals, cuffs and anything else) keep the bangle (aana) list.
 * Matched on words in the style name, so "Tennis" and "Tennis Bracelet" are treated alike.
 */
export const LOOSE_BRACELET_WORDS = ['tennis', 'chain', 'single line', 'station', 'loose'];
export const isLooseBracelet = (style?: string | null) => { const s = (style || '').toLowerCase(); return LOOSE_BRACELET_WORDS.some(w => s.includes(w)); };

export type SizeType = 'ring' | 'bangle' | 'bracelet-inch' | 'necklace' | 'free';
export function getSizeType(category?: string | null, style?: string | null): SizeType {
  if (category === 'Ring') return 'ring';
  if (category === 'Bangle') return 'bangle';
  if (category === 'Bracelet') return isLooseBracelet(style) ? 'bracelet-inch' : 'bangle';
  if (category === 'Necklace' || category === 'Necklace Earrings' || category === 'Chain Pendant') return 'necklace';
  return 'free';
}
/** Size choices for a category + style, or null for free text. A stored value outside the list must still be shown. */
export function sizeOptions(category?: string | null, style?: string | null): string[] | null {
  const t = getSizeType(category, style);
  return t === 'ring' ? RING_SIZES : t === 'bangle' ? BANGLE_SIZES : t === 'bracelet-inch' ? BRACELET_INCH_SIZES : t === 'necklace' ? NECKLACE_SIZES : null;
}

export function buildQueueCode(designNumber: string, categoryCode: string, styleCode: string): string {
  if (designNumber && categoryCode && styleCode) return `${designNumber}-${categoryCode}-${styleCode}`;
  if (designNumber && categoryCode) return `${designNumber}-${categoryCode}`;
  return categoryCode;
}

/** Re-prefix a design number when the category changes: "P0217" + Ring -> "RNG-P0217". */
export function prefixDesignNumber(designNumber: string, categoryCode: string): string {
  if (!categoryCode) return designNumber;
  const known = Object.values(CATEGORY_MAP).map(c => c.code);
  const dash = designNumber.indexOf('-');
  const prefix = dash !== -1 ? designNumber.slice(0, dash) : '';
  const stripped = known.includes(prefix) ? designNumber.slice(dash + 1) : designNumber;
  return `${categoryCode}-${stripped}`;
}

export const PRODUCT_STATUSES = ['Pending', 'Needs Manual Check', 'Hold', 'Rejected', 'Approved'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export const STONE_TYPES = ['Diamond', 'Colourstone', 'Colored Diamond', 'Pearl'] as const;
export const BASE_SHAPES = ['ROUND', 'PEAR', 'MARQUISE', 'OVAL', 'PRINCESS', 'CUSHION', 'EMERALD', 'RADIANT', 'BAGUETTE', 'HEART', 'TRILLION', 'LOZENGE'];
export const BASE_COLOURS = ['WHITE', 'YELLOW', 'PINK', 'BLUE', 'GREEN', 'BROWN', 'BLACK'];
export const GOLD_CARATS = ['9kt', '14kt', '18kt'] as const;
export const GOLD_COLOURS = ['Yellow', 'White', 'Rose'] as const;
