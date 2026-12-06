import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes, createHash } from 'node:crypto';
import { User, Category, Product, Cart, Wishlist, Order } from './models.js';
import mongoose from 'mongoose';
import { EventEmitter } from 'node:events';


export function fail(status, message) {
    throw Object.assign(new Error(message), { status });
}
function found(record, message = 'Record not found') {
    if (!record) fail(404, message);
    return record;
}
function id(value) {
    if (typeof value !== 'string' || !mongoose.isValidObjectId(value)) fail(400, 'Invalid record ID');
    return value;
}
function str(value, label, min = 1, max = 200) {
    if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) fail(400, `${label} must be ${min}–${max} characters`);
    return value.trim();
}
function integer(value, label, min, max) {
    if (!Number.isInteger(value) || value < min || value > max) fail(400, `Invalid ${label}`);
    return value;
}
export const storeEvents = new EventEmitter();


const hash = t => createHash('sha256').update(t).digest('hex');
const week = 7 * 24 * 60 * 60 * 1000;
const cookie = () => ({ httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/api/auth' });
function safe(user) {
    const { _id, name, email, role, addresses } = user;
    return { _id, name, email, role, addresses };
}
const access = u => jwt.sign({ sub: String(u._id), role: u.role, version: u.sessionVersion }, process.env.JWT_SECRET, { expiresIn: '15m', algorithm: 'HS256' });
function password(value) { if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value) > 72)
    fail(400, 'Password must be at least 8 characters and at most 72 bytes'); return value; }
async function session(user, res) {
    const token = randomBytes(32).toString('hex');
    const u = await User.findByIdAndUpdate(user._id, { $set: { refreshHash: hash(token), refreshExpiresAt: new Date(Date.now() + week) }, $inc: { sessionVersion: 1 } }, { new: true });
    res.cookie('atelier_refresh', token, { ...cookie(), maxAge: week });
    return { token: access(u), user: safe(u) };
}
export async function register(req, res) {
    const name = str(req.body.name, 'Name', 2, 100), email = str(req.body.email, 'Email', 5, 150).toLowerCase();
    const passwordHash = await bcrypt.hash(password(req.body.password), 10);
    const user = await User.create({ name, email, passwordHash, role: 'Customer' });
    res.status(201).json(await session(user, res));
}
export async function login(req, res) {
    const email = str(req.body.email, 'Email', 5, 150).toLowerCase();
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(password(req.body.password), user.passwordHash))) fail(401, 'Incorrect email or password');
    res.json(await session(user, res));
}
export async function refresh(req, res) {
    const token = req.cookies.atelier_refresh;
    if (!token) fail(401, 'No active session');
    const user = await User.findOne({ refreshHash: hash(token), refreshExpiresAt: { $gt: new Date() } });
    if (!user) fail(401, 'Session expired');
    res.json({ token: access(user), user: safe(user) });
}
export async function logout(req, res) {
    const token = req.cookies.atelier_refresh;
    if (token)
        await User.updateOne({ refreshHash: hash(token) }, { $unset: { refreshHash: 1, refreshExpiresAt: 1 }, $inc: { sessionVersion: 1 } });
    res.clearCookie('atelier_refresh', cookie());
    res.json({ message: 'Signed out' });
}
export async function profile(req, res) { res.json(safe(req.user)); }
export async function editProfile(req, res) {
    if (req.method === 'PATCH') req.user.name = str(req.body.name, 'Name', 2, 100);
    else if (req.method === 'POST') {
        const { label, recipient, phone, street, city, state, pin } = req.body;
        req.user.addresses.push({ label, recipient, phone, street, city, state, pin });
    } else found(req.user.addresses.id(id(req.params.id)), 'Address not found').deleteOne();
    await req.user.save();
    res.status(req.method === 'POST' ? 201 : 200).json(safe(req.user));
}

export async function categories(req, res) { res.json(await Category.find().sort('name')); }


async function saveRecord(Model, req, res, fields) {
    if (req.params.id) {
        const record = await Model.findByIdAndUpdate(id(req.params.id), fields, { new: true, runValidators: true });
        return res.json(found(record));
    }
    res.status(201).json(await Model.create(fields));
}
export async function saveCategory(req, res) {
    const name = str(req.body.name, 'Category', 2, 60);
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!slug) fail(400, 'Use letters or numbers in category');
    await saveRecord(Category, req, res, { name, slug });
}
export async function deleteCategory(req, res) {
    const key = id(req.params.id);
    if (await Product.exists({ categoryId: key })) fail(409, 'Move or remove products in this category first');
    if (!await Category.findByIdAndDelete(key)) fail(404, 'Category not found');
    res.json({ message: 'Category removed' });
}
export async function listProducts(req, res) {
    const { search, category, max, stock, sort } = req.query;
    const filter = { status: 'Active' };
    if (search) {
        const term = str(search, 'Search', 1, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(term, 'i');
        filter.$or = [{ name: regex }, { description: regex }];
    }
    if (category) filter.categoryId = id(category);
    if (max) filter.price = { $lte: integer(Number(max), 'price', 1, 1000000) };
    if (stock === 'true') filter.stock = { $gt: 0 };
    const sorts = { low: 'price', high: '-price', name: 'name', new: '-createdAt' };
    const page = Math.max(1, Math.min(1000, Math.floor(Number(req.query.page) || 1)));
    const limit = 12;
    const products = await Product.find(filter).populate('categoryId', 'name')
        .sort(Object.hasOwn(sorts, sort) ? sorts[sort] : sorts.new).skip((page - 1) * limit).limit(limit);
    const total = await Product.countDocuments(filter);
    res.json({ products, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
}
export async function productDetail(req, res) {
    const product = await Product.findOne({ _id: id(req.params.id), status: 'Active' }).populate('categoryId', 'name');
    res.json(found(product, 'Product not found'));
}
export async function allProducts(req, res) {
    res.json(await Product.find().populate('categoryId', 'name').sort('-createdAt'));
}
export async function saveProduct(req, res) {
    const { name, description, price, stock, images, variants, status } = req.body;
    const categoryId = id(req.body.categoryId);
    if (!await Category.exists({ _id: categoryId })) fail(400, 'Choose a valid category');
    if (!Array.isArray(images) || !Array.isArray(variants)) fail(400, 'Images and variants must be lists');
    if (typeof name !== 'string' || typeof description !== 'string' || !Number.isInteger(price) || !Number.isInteger(stock)) fail(400, 'Complete all product fields');
    if ([...images, ...variants].some(value => typeof value !== 'string' || !value.trim())) fail(400, 'Invalid image or variant');
    
    await saveRecord(Product, req, res, { name, description, price, stock, images: images.map(x => x.trim()), variants: variants.map(x => x.trim()), status: status || 'Active', categoryId });
}
export async function removeProduct(req, res) {
    found(await Product.findByIdAndDelete(id(req.params.id)), 'Product not found');
    res.json({ message: 'Product deleted' });
}

function getCart(userId) {
    return Cart.findOneAndUpdate({ userId }, { $setOnInsert: { items: [] } }, { upsert: true, new: true });
}
export async function getCartItems(req, res) {
    const cart = await getCart(req.user._id);
    res.json(await cart.populate('items.productId'));
}
export async function saveCart(req, res) {
    const cart = await getCart(req.user._id);
    let item;
    if (req.method === 'POST') {
        const productId = id(req.body.productId), variant = str(req.body.variant, 'Variant', 1, 40);
        item = cart.items.find(i => String(i.productId) === productId && i.variant === variant);
        if (!item) {
            cart.items.push({ productId, variant, quantity: 0 });
            item = cart.items[cart.items.length - 1];
        }
        item.quantity += integer(req.body.quantity, 'quantity', 1, 99);
    } else {
        item = found(cart.items.id(id(req.params.id)), 'Cart item not found');
        if (req.method === 'DELETE') item.deleteOne();
        else item.quantity = integer(req.body.quantity, 'quantity', 1, 99);
    }
    if (req.method !== 'DELETE') {
        const product = await Product.findOne({ _id: item.productId, status: 'Active' });
        if (!product || !product.variants.includes(item.variant)) fail(409, 'Product or variant unavailable');
        const total = cart.items.filter(i => String(i.productId) === String(item.productId)).reduce((sum, i) => sum + i.quantity, 0);
        if (item.quantity > 99 || total > product.stock) fail(409, 'Not enough stock');
    }
    await cart.save();
    res.json(await cart.populate('items.productId'));
}
export async function getWishlist(req, res) { const w = await Wishlist.findOne({ userId: req.user._id }).populate({ path: 'productIds', match: { status: 'Active' } }); res.json(w?.productIds || []); }
export async function saveWishlist(req, res) {
    const key = id(req.params.id), filter = { userId: req.user._id };
    if (req.method === 'DELETE') {
        await Wishlist.updateOne(filter, { $pull: { productIds: key } });
    } else {
        if (!await Product.exists({ _id: key, status: 'Active' })) fail(404, 'Product not found');
        await Wishlist.updateOne(filter, { $addToSet: { productIds: key } }, { upsert: true });
    }
    res.json({ message: 'Wishlist updated' });
}

async function withStock(items, direction, saveOrder) {
    const changed = [];
    try {
        for (const { productId, quantity } of items) {
            const filter = { _id: productId };
            if (direction === -1) Object.assign(filter, { status: 'Active', stock: { $gte: quantity } });
            const result = await Product.updateOne(filter, { $inc: { stock: direction * quantity } });
            if (!result.matchedCount && direction === -1) fail(409, 'Not enough stock. Please retry');
            if (result.matchedCount) changed.push({ productId, quantity });
        }
        return await saveOrder();
    } catch (error) {
        for (const { productId, quantity } of changed)
            await Product.updateOne({ _id: productId }, { $inc: { stock: -direction * quantity } });
        throw error;
    }
}
export async function checkout(req, res) {
    const { paymentMethod = 'Demo', payment, addressId } = req.body;
    if (!['UPI', 'Card', 'Wallet', 'Net Banking', 'Demo'].includes(paymentMethod)) fail(400, 'Invalid payment method');
    if (payment !== 'mock-success') fail(400, 'Mock payment was not completed. No order created.');
    const user = req.user;
    const address = user.addresses.id(id(addressId));
    if (!address) fail(400, 'Select your delivery address');
    const cart = await Cart.findOne({ userId: user._id }).populate('items.productId');
    if (!cart?.items.length) fail(400, 'Cart is empty');
    const items = [];
    let subtotal = 0;
    for (const item of cart.items) {
        const p = item.productId;
        if (!p || p.status !== 'Active' || !p.variants.includes(item.variant)) fail(409, 'An item is no longer available');
        integer(item.quantity, 'quantity', 1, 99);
        subtotal += p.price * item.quantity;
        items.push({ productId: p._id, name: p.name, image: p.images[0], variant: item.variant, price: p.price, quantity: item.quantity });
    }
    const shipping = subtotal >= 2000 ? 0 : 99;
    const created = await withStock(items, -1, async () => {
        const order = await Order.create({ userId: user._id, addressSnapshot: address.toObject(), itemsSnapshot: items, subtotal, shipping, total: subtotal + shipping, paymentMethod, history: [{ status: 'Placed' }] });
        try {
            cart.items = [];
            await cart.save();
        } catch (error) {
            await Order.deleteOne({ _id: order._id });
            throw error;
        }
        return order;
    });
    storeEvents.emit('order', created);
    res.status(201).json(created);
}
export async function myOrders(req, res) { res.json(await Order.find({ userId: req.user._id }).sort('-createdAt')); }
export async function orderDetail(req, res) {
    const query = { _id: id(req.params.id) };
    if (req.user.role !== 'Admin') query.userId = req.user._id;
    res.json(found(await Order.findOne(query), 'Order not found'));
}
export async function allOrders(req, res) { res.json(await Order.find().populate('userId', 'name email').sort('-createdAt')); }
const next = { Placed: ['Confirmed', 'Cancelled'], Confirmed: ['Shipped', 'Cancelled'], Shipped: ['Delivered'], Delivered: [], Cancelled: [] };
export async function changeStatus(req, res) {
    const order = found(await Order.findById(id(req.params.id)), 'Order not found');
    const status = req.body.status;
    if (!next[order.orderStatus]?.includes(status)) fail(400, 'Invalid order status transition');
    const cancelled = status === 'Cancelled';
    await withStock(cancelled ? order.itemsSnapshot : [], 1, async () => {
        if (cancelled) order.paymentStatus = 'Mock refunded';
        order.orderStatus = status;
        order.history.push({ status });
        await order.save();
    });
    storeEvents.emit('order', order);
    res.json(order);
}
export async function orderStats(req, res) {
    const byStatus = await Order.aggregate([
        { $group: { _id: '$orderStatus', count: { $sum: 1 }, revenue: { $sum: '$total' } } }
    ]);
    const orders = byStatus.reduce((sum, group) => sum + group.count, 0);
    const revenue = byStatus.filter(group => group._id !== 'Cancelled').reduce((sum, group) => sum + group.revenue, 0);
    const products = await Product.countDocuments({ status: 'Active' });
    const customers = await User.countDocuments({ role: 'Customer' });
    const lowStock = await Product.find({ stock: { $lte: 5 }, status: 'Active' }).select('name stock').limit(10);
    res.json({ revenue, orders, products, customers, byStatus, lowStock });
}