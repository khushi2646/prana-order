import mongoose, { Schema, Types } from 'mongoose';

// ── Sub-schemas ───────────────────────────────────────────────────────────────

const StoneLineSchema = new Schema(
  {
    shape:         { type: String },
    size:          { type: String },
    colour:        { type: String },
    piecesPerUnit: { type: Number },
    totalPieces:   { type: Number },
  },
  { _id: false },
);

const OrderProductSchema = new Schema(
  {
    productRef:          { type: Types.ObjectId, ref: 'Product', default: null },
    productCode:         { type: String, required: true },
    isNewProduct:        { type: Boolean, default: false },
    newProductDescription: { type: String },
    quantity:            { type: Number, required: true, min: 1 },
    goldColours:         { type: [String], default: [] },
    goldCarat:           { type: String, enum: ['9kt', '14kt', '18kt'] },
    findings:            { type: String },
    stoneLines:          [StoneLineSchema],
    stage:               { type: String, enum: ['cad', 'diamond_procurement', 'assorting', 'manufacturing', 'order_received'], default: 'cad' },
    remarks:             { type: String },
    isVendorProduct:          { type: Boolean, default: false },
    vendorDescription:        { type: String },
    vendorDesignCode:         { type: String, default: null },
    vendorReferenceImageUrl:  { type: String, default: null },
    vendorFollowUps:          { type: [{ date: Date, notes: String }], default: [] },
    isCancelled:              { type: Boolean, default: false },
  },
  { _id: false },
);

const FollowUpSchema = new Schema(
  {
    date:  { type: Date },
    notes: { type: String },
  },
  { _id: false },
);

// ── Order schema ──────────────────────────────────────────────────────────────

const OrderSchema = new Schema({
  orderId:      { type: String, required: true, unique: true },
  orderType:    { type: String, enum: ['stock', 'customer'], required: true },
  customerName: { type: String, required: true },
  phoneNumber:  { type: String },
  goldRate: {
    isFixed:   { type: Boolean },
    fixedRate: { type: Number },
  },
  targetBudget: { type: Number },
  deliveryDate: { type: Date },
  isUrgent:     { type: Boolean, default: false },
  remarks:      { type: String },
  followUps:    [FollowUpSchema],
  products:     [OrderProductSchema],
  status:       { type: String, enum: ['open', 'closed'], default: 'open' },
  closedAt:     { type: Date, default: null },
  // A closed order stays in the board's Order Received column until someone clears it by hand.
  offBoard:     { type: Boolean, default: false },
  createdAt:    { type: Date, default: Date.now },
  updatedAt:    { type: Date, default: Date.now },
});

OrderSchema.index({ createdAt: -1 });

// ── Validators ────────────────────────────────────────────────────────────────

OrderSchema.pre('save', function () {
  if (this.followUps && this.followUps.length > 3) {
    throw new Error('An order cannot have more than 3 follow-ups');
  }
  for (const p of this.products as unknown as Array<{ vendorFollowUps?: unknown[] }>) {
    if (p.vendorFollowUps && p.vendorFollowUps.length > 5) {
      throw new Error('Maximum 5 vendor follow-ups allowed per product');
    }
  }
  // Auto-close / reopen
  const live = (this.products as unknown as Array<{ stage?: string; isCancelled?: boolean }>).filter(p => !p.isCancelled);
  const closed = live.length > 0 && live.every(p => p.stage === 'order_received');
  if (closed && this.status !== 'closed') { this.status = 'closed'; this.closedAt = new Date(); }
  if (!closed && this.status !== 'open') { this.status = 'open'; this.closedAt = null; }
  if (!closed) this.offBoard = false;
  this.updatedAt = new Date();
});

// ── Model ─────────────────────────────────────────────────────────────────────

export default mongoose.models.Order || mongoose.model('Order', OrderSchema);
