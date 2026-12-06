import express from 'express';
import jwt from 'jsonwebtoken';
import { User } from './models.js';
import * as c from './controllers.js';

const router = express.Router();
const run = fn => (req, res, next) => fn(req, res, next).catch(next);


let pending = Promise.resolve();
const write = fn => (req, res, next) => {
    pending = pending.then(() => fn(req, res)).catch(next);
};
export async function verifyAccess(token) {
    let decoded;
    try { decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] }); }
    catch { c.fail(401, 'Please sign in again'); }
    const user = await User.findById(decoded.sub);
    if (!user || decoded.version !== user.sessionVersion) c.fail(401, 'Session expired');
    return user;
}
const auth = run(async (req, res, next) => {
    const [type, token] = (req.headers.authorization || '').split(' ');
    if (type !== 'Bearer' || !token) c.fail(401, 'Sign in to continue');
    req.user = await verifyAccess(token);
    next();
});
const role = name => (req, res, next) => {
    if (req.user.role !== name) return res.status(403).json({ message: 'Access denied for this role' });
    next();
};
const admin = [auth, role('Admin')], customer = [auth, role('Customer')];
export function logger(req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    console.log(req.method, req.path);
    next();
}
export function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);
    if (err.code === 11000) return res.status(409).json({ message: 'This record already exists' });
    const status = err.status || (['ValidationError', 'CastError'].includes(err.name) ? 400 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ message: status >= 500 ? 'Server error. Please try again.' : err.message });
}


router.post('/auth/register', run(c.register));
router.post('/auth/login', run(c.login));
router.post('/auth/refresh', run(c.refresh));
router.post('/auth/logout', run(c.logout));
router.get('/auth/profile', auth, run(c.profile));
router.patch('/auth/profile', auth, run(c.editProfile));
router.post('/auth/addresses', auth, run(c.editProfile));
router.delete('/auth/addresses/:id', auth, run(c.editProfile));

router.get('/categories', run(c.categories));
router.post('/categories', ...admin, write(c.saveCategory));
router.put('/categories/:id', ...admin, write(c.saveCategory));
router.delete('/categories/:id', ...admin, write(c.deleteCategory));
router.get('/products', run(c.listProducts));
router.get('/products/admin', ...admin, run(c.allProducts));
router.get('/products/:id', run(c.productDetail));
router.post('/products', ...admin, write(c.saveProduct));
router.put('/products/:id', ...admin, write(c.saveProduct));
router.delete('/products/:id', ...admin, write(c.removeProduct));

router.get('/cart', ...customer, run(c.getCartItems));
router.post('/cart', ...customer, write(c.saveCart));
router.patch('/cart/:id', ...customer, write(c.saveCart));
router.delete('/cart/:id', ...customer, write(c.saveCart));
router.get('/wishlist', ...customer, run(c.getWishlist));
router.put('/wishlist/:id', ...customer, run(c.saveWishlist));
router.delete('/wishlist/:id', ...customer, run(c.saveWishlist));
router.post('/orders', ...customer, write(c.checkout));
router.get('/orders/mine', ...customer, run(c.myOrders));
router.get('/orders/:id', auth, run(c.orderDetail));

router.get('/admin/orders', ...admin, run(c.allOrders));
router.get('/admin/stats', ...admin, run(c.orderStats));
router.patch('/admin/orders/:id', ...admin, write(c.changeStatus));
export default router;