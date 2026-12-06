import mongoose from 'mongoose';

const address = new mongoose.Schema({
    label: { type: String, required: true, trim: true, maxlength: 40 },
    recipient: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, required: true, match: /^\d{10}$/ },
    street: { type: String, required: true, trim: true, maxlength: 250 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    state: { type: String, required: true, trim: true, maxlength: 80 },
    pin: { type: String, required: true, match: /^\d{6}$/ }
});
const userSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['Customer', 'Admin'], default: 'Customer' },
    addresses: [address],
    refreshHash: { type: String, select: false },
    refreshExpiresAt: { type: Date, select: false },
    sessionVersion: { type: Number, default: 0 }
}, { timestamps: true });
export const User = mongoose.model('User', userSchema);

const categorySchema = new mongoose.Schema({ name: { type: String, required: true, trim: true, unique: true, maxlength: 60 }, slug: { type: String, required: true, unique: true } }, { timestamps: true });
export const Category = mongoose.model('Category', categorySchema);

const productSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    description: { type: String, required: true, trim: true, minlength: 5, maxlength: 2000 },
    price: { type: Number, required: true, min: 1, max: 1000000, validate: Number.isInteger },
    images: { type: [String], validate: v => v.length > 0 && v.length <= 5 && v.every(x => x.length <= 500 && /^\/products\/[\w-]+\.svg$|^https:\/\//.test(x)) },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
    stock: { type: Number, required: true, min: 0, max: 100000, validate: Number.isInteger },
    variants: { type: [String], default: ['Standard'], validate: v => v.length > 0 && v.length <= 12 && new Set(v).size === v.length && v.every(x => x.trim() && x.length <= 40) },
    catalogBatch: { type: String, select: false },
    catalogImageHash: { type: String, select: false },
    status: { type: String, enum: ['Active', 'Archived'], default: 'Active' }
}, { timestamps: true });
productSchema.index({ categoryId: 1, price: 1 });
export const Product = mongoose.model('Product', productSchema);

const cartSchema = new mongoose.Schema({ userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true }, items: [{ productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true }, variant: { type: String, required: true }, quantity: { type: Number, min: 1, max: 99, required: true, validate: Number.isInteger } }] }, { timestamps: true });
export const Cart = mongoose.model('Cart', cartSchema);

const wishlistSchema = new mongoose.Schema({ userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true }, productIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }] });
export const Wishlist = mongoose.model('Wishlist', wishlistSchema);

export const statuses = ['Placed', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'];
const orderSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    addressSnapshot: { label: String, recipient: String, phone: String, street: String, city: String, state: String, pin: String },
    itemsSnapshot: [{ productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' }, name: String, image: String, variant: String, price: Number, quantity: Number }],
    subtotal: { type: Number, required: true }, shipping: { type: Number, required: true }, total: { type: Number, required: true },
    paymentMethod: { type: String, enum: ['UPI', 'Card', 'Wallet', 'Net Banking', 'Demo'], default: 'Demo' },
    paymentStatus: { type: String, enum: ['Mock paid', 'Mock refunded'], default: 'Mock paid' },
    orderStatus: { type: String, enum: statuses, default: 'Placed' },
    history: [{ status: String, at: { type: Date, default: Date.now } }]
}, { timestamps: true });
export const Order = mongoose.model('Order', orderSchema);


export async function connectDB() {
    if (!process.env.MONGO_URI)
        throw new Error('MONGO_URI is missing in .env');
    await mongoose.connect(process.env.MONGO_URI);
    console.log('MongoDB connected');
}
