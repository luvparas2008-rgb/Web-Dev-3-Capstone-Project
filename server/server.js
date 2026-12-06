import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { connectDB, User, Category, Product } from './models.js';
import router, { logger, errorHandler, verifyAccess } from './routes.js';
import { storeEvents } from './controllers.js';


if (!existsSync('.env')) writeFileSync('.env', readFileSync('.env.example'));
const env = readFileSync('.env', 'utf8');
const secret = process.env.JWT_SECRET || dotenv.parse(env).JWT_SECRET;
if (!secret || secret.length < 32 || /^(replace_with|PASTE_)/.test(secret)) {
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    writeFileSync('.env', env.replace(/^\s*JWT_SECRET\s*=.*$/gm, '') + '\nJWT_SECRET=' + process.env.JWT_SECRET + '\n');
}
dotenv.config();

await connectDB();
if (process.argv.includes('--setup')) {
    
    for (const role of ['Admin', 'Customer']) {
        const email = role.toLowerCase() + '@atelier.demo';
        const password = process.env[`DEMO_${role.toUpperCase()}_PASSWORD`] || role + 'Demo@123';
        if (!await User.exists({ email }))
            await User.create({ name: 'Demo ' + role, email, role, passwordHash: await bcrypt.hash(password, 10) });
    }
    for (const name of ['Tech', 'Carry', 'Home', 'Wear'])
        await Category.updateOne({ slug: name.toLowerCase() }, { $setOnInsert: { name } }, { upsert: true });
    if (!await Product.exists({})) {
        const categoryNames = { Tech: 'Tech', Carry: 'Carry', Home: 'Home', Wear: 'Wear' };
        const categories = await Category.find({ name: { $in: Object.values(categoryNames) } }).lean();
        const categoryByName = Object.fromEntries(categories.map(category => [category.name, category._id]));
        const catalogue = [
            ['Everyday Headphones', 'Comfortable wireless headphones for music, calls and focused work.', 2499, 'Tech', 'headphones', 18, ['Black', 'Sand']],
            ['Compact Mechanical Keyboard', 'A responsive compact keyboard for study, work and everyday gaming.', 3299, 'Tech', 'keyboard', 14, ['Cream', 'Sand']],
            ['Portable Speaker', 'A compact speaker with clear sound for home, travel and gatherings.', 1899, 'Tech', 'speaker', 22, ['Blue', 'Stone']],
            ['Weekender Backpack', 'A sturdy everyday backpack with room for a laptop and daily essentials.', 2799, 'Carry', 'backpack', 16, ['Olive', 'Black']],
            ['Canvas Tote', 'A spacious reusable tote for shopping, commute and weekend errands.', 999, 'Carry', 'tote', 30, ['Natural', 'Black']],
            ['Insulated Flask', 'A reusable insulated bottle to keep drinks hot or cold on the go.', 1499, 'Carry', 'flask', 24, ['Green', 'Sand']],
            ['Textured Cushion', 'A soft accent cushion that adds comfort and colour to your room.', 1299, 'Home', 'cushion', 20, ['Clay', 'Cream']],
            ['Studio Table Lamp', 'A warm, focused desk lamp for reading and workspaces.', 2199, 'Home', 'lamp', 12, ['Wood', 'Black']],
            ['Stoneware Mug', 'A comfortable everyday mug for tea, coffee and slow mornings.', 699, 'Home', 'mug', 35, ['Cream', 'Blue']],
            ['Classic Cap', 'A relaxed everyday cap with an adjustable back closure.', 899, 'Wear', 'cap', 28, ['Olive', 'Sand']],
            ['Cloud Trainers', 'Lightweight everyday sneakers for comfortable all-day wear.', 3499, 'Wear', 'sneakers', 17, ['White', 'Black']],
            ['Minimal Watch', 'A clean everyday watch with a simple face and adjustable strap.', 2899, 'Wear', 'watch', 15, ['Black', 'Brown']]
        ];
        await Product.insertMany(catalogue.map(([name, description, price, category, artwork, stock, variants]) => ({
            name,
            description,
            price,
            stock,
            categoryId: categoryByName[category],
            images: [`/products/${artwork}.svg`, `/products/${artwork}-detail.svg`],
            variants,
            status: 'Active'
        })));
    }
    console.log('Setup complete. Existing data preserved.');
    await mongoose.disconnect();
} else startServer();

function startServer() {
    const app = express();
    const origin = process.env.CLIENT_URL || 'http://localhost:5173';
    app.disable('x-powered-by');
    app.use(cors({ origin, credentials: true }), express.json({ limit: '100kb' }), cookieParser(), logger);
    app.use('/api/auth', (req, res, next) => {
        if (req.headers.origin && req.headers.origin !== origin) return res.status(403).json({ message: 'Origin not allowed' });
        next();
    });
    const artwork = JSON.parse(readFileSync(new URL('../client/artwork.json', import.meta.url), 'utf8'));
    app.get('/products/:file', (req, res) => {
        if (!Object.hasOwn(artwork, req.params.file)) return res.sendStatus(404);
        res.type('svg').set('X-Content-Type-Options', 'nosniff').send(artwork[req.params.file]);
    });
    app.get('/api/health', (req, res) => res.json({ message: 'CALIO API is running' }));
    app.use('/api', router);
    app.use((req, res) => res.status(404).json({ message: 'Route not found' }));
    app.use(errorHandler);
    const server = createServer(app);
    const io = new Server(server, { cors: { origin, credentials: true } });
    io.use(async (socket, next) => {
        try { socket.user = await verifyAccess(socket.handshake.auth.token); next(); }
        catch { next(new Error('Unauthorized')); }
    });
    io.on('connection', socket => {
        socket.join('user:' + socket.user._id);
        if (socket.user.role === 'Admin') socket.join('admins');
    });
    storeEvents.on('order', order => io.to('user:' + order.userId).to('admins').emit('orderChanged', { id: String(order._id) }));
    server.listen(process.env.PORT || 5000, () => console.log('Shopverse API started'));
}