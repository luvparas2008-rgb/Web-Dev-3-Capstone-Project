import React, { useState, useEffect, useContext, useCallback, createContext } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Link, NavLink, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import './style.css';

const iconPaths = {
    "ShoppingBag": "M4 7h16l-1 14H5L4 7 M8 8V5a4 4 0 0 1 8 0v3",
    "Heart": "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z",
    "UserRound": "M20 21a8 8 0 0 0-16 0 M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
    "ArrowUpRight": "M7 17 17 7 M7 7h10v10",
    "Menu": "M3 6h18 M3 12h18 M3 18h18",
    "X": "m6 6 12 12 M18 6 6 18",
    "Search": "M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
    "ArrowRight": "M4 12h16 M14 6l6 6-6 6",
    "Package": "M3 7l9-5 9 5v10l-9 5-9-5Z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5",
    "ShieldCheck": "M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z M9 12l2 2 4-4",
    "Truck": "M3 5h12v13H3z M15 10h4l3 4v4h-7 M7 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4 M18 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4",
    "SlidersHorizontal": "M3 6h18 M3 12h18 M3 18h18 M8 3v6 M15 9v6 M10 15v6",
    "MapPin": "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
    "CheckCircle": "M22 12a10 10 0 1 1-10-10 10 10 0 0 1 10 10Z M7 12l3 3 7-7",
    "Trash2": "M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7",
    "LayoutDashboard": "M3 3h7v9H3z M14 3h7v5h-7z M3 16h7v5H3z M14 12h7v9h-7z",
    "Layers": "m12 2 10 6-10 6L2 8Z M2 12l10 6 10-6 M2 16l10 6 10-6",
    "Users": "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M22 21v-2a4 4 0 0 0-3-4 M16 4a4 4 0 0 1 0 8",
    "IndianRupee": "M6 4h13 M6 9h13 M6 4h4a5 5 0 0 1 0 10H6l11 7",
    "Plus": "M12 4v16 M4 12h16",
    "Pencil": "m4 16 12-12 4 4L8 20H4Z M14 6l4 4"
};
function makeIcon(name) { return function Icon({ size = 24, strokeWidth = 1.8, fill = "none", ...props }) { return <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d={iconPaths[name]}/></svg>; }; }
const { ShoppingBag, Heart, UserRound, ArrowUpRight, Menu, X, Search, ArrowRight, Package, ShieldCheck, Truck, SlidersHorizontal, MapPin, CheckCircle, Trash2, LayoutDashboard, Layers, Users, IndianRupee, Plus, Pencil } = Object.fromEntries(Object.keys(iconPaths).map(name => [name, makeIcon(name)]));

let token = '';
let refreshPromise;
function setToken(value) { token = value || ''; }
async function api(path, options = {}, retry = true) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch('/api' + path, {
        method: options.method || 'GET',
        credentials: 'include',
        headers,
        body: JSON.stringify(options.body)
    });
    const data = await res.json().catch(() => ({ message: 'Unable to reach API' }));
    if (res.status === 401 && retry && !['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'].includes(path)) {
        try {
            refreshPromise ??= api('/auth/refresh', { method: 'POST' }, false).then(d => { setToken(d.token); return d; }).finally(() => { refreshPromise = null; });
            await refreshPromise;
        }
        catch {
            setToken('');
            window.dispatchEvent(new Event('session-expired'));
            throw new Error('Please sign in again');
        }
        return api(path, options, false);
    }
    if (!res.ok)
        throw new Error(data.message || 'Request failed');
    return data;
}

const Store = createContext();
const useStore = () => useContext(Store);
function StoreProvider({ children }) {
    const [user, setUser] = useState(null), [ready, setReady] = useState(false), [cart, setCart] = useState([]), [wishlist, setWishlist] = useState([]), [toast, setToast] = useState(null);
    const notify = useCallback((message, error = false) => setToast({ message, error, id: Date.now() }), []);
    useEffect(() => { if (!toast)
        return; const timer = setTimeout(() => setToast(null), 3500); return () => clearTimeout(timer); }, [toast]);
    const sync = useCallback(async () => { const [c, w] = await Promise.all([api('/cart'), api('/wishlist')]); setCart(c.items); setWishlist(w); }, []);
    useEffect(() => { api('/auth/refresh', { method: 'POST' }, false).then(d => { setToken(d.token); setUser(d.user); }).catch(() => { }).finally(() => setReady(true)); const expire = () => { setUser(null); setCart([]); setWishlist([]); }; window.addEventListener('session-expired', expire); return () => window.removeEventListener('session-expired', expire); }, []);
    useEffect(() => { if (user?.role === 'Customer')
        sync().catch(e => notify(e.message, true));
    else {
        setCart([]);
        setWishlist([]);
    } }, [user?.role, user?._id, sync, notify]);
    async function login(path, body) { const d = await api('/auth/' + path, { method: 'POST', body }); setToken(d.token); setUser(d.user); return d.user; }
    async function logout() { await api('/auth/logout', { method: 'POST' }); setToken(''); setUser(null); setCart([]); setWishlist([]); }
    async function add(productId, variant, quantity = 1) { const c = await api('/cart', { method: 'POST', body: { productId, variant, quantity } }); setCart(c.items); notify('Added to your cart'); }
    async function change(item, quantity) { const c = await api('/cart/' + item, { method: quantity === 0 ? 'DELETE' : 'PATCH', ...(quantity ? { body: { quantity } } : {}) }); setCart(c.items); }
    async function toggle(id) { const exists = wishlist.some(p => p._id === id); await api('/wishlist/' + id, { method: exists ? 'DELETE' : 'PUT' }); setWishlist(await api('/wishlist')); notify(exists ? 'Removed from wishlist' : 'Saved to wishlist'); }
    return <Store.Provider value={{ user, setUser, ready, cart, setCart, wishlist, login, logout, add, change, toggle, notify }}>{children}{toast && <div role="status" className={'toast ' + (toast.error ? 'error' : '')}>{toast.message}<button onClick={() => setToast(null)} aria-label="Dismiss">×</button></div>}</Store.Provider>;
}

const money = n => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);
const imgFallback = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240"><rect width="320" height="240" fill="#f7e9e8"/><text x="160" y="120" text-anchor="middle" fill="#765b68" font-size="15" font-family="Arial">Image unavailable</text></svg>');
function ProductImage({ src, alt, ...rest }) { return <img loading="lazy" decoding="async" src={src || imgFallback} alt={alt} onError={e => { if (e.currentTarget.getAttribute('src') !== imgFallback)
    e.currentTarget.src = imgFallback; }} {...rest}/>; }
function Brand() { return <Link className="brand" to="/"><span className="brandmark">◆</span>CALIO<small>Good finds, simply.</small></Link>; }
function Header() { const { user, cart, wishlist, logout, notify } = useStore(), nav = useNavigate(), [open, setOpen] = useState(false); return <><div className="announcement">Fresh picks for everyday living <span>◆</span> Free delivery over ₹2,000</div><header className="header"><div className="nav wrap"><button className="icon mobile" onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X /> : <Menu />}</button><Brand /><nav className={open ? 'links open' : 'links'} onClick={() => setOpen(false)}><NavLink to="/" end>Home</NavLink><Link to="/shop">Shop</Link><Link to="/shop?categoryName=Tech">Tech</Link><Link to="/shop?categoryName=Carry">Carry</Link><Link to="/shop?categoryName=Home">Home & living</Link><Link to="/shop?categoryName=Wear">Wear</Link>{user?.role === 'Admin' && <NavLink to="/admin">Admin</NavLink>}</nav><div className="navicons"><Link to="/shop" aria-label="Search"><Search size={20}/></Link>{user?.role !== 'Admin' && <><Link to="/wishlist" aria-label="Wishlist"><Heart size={21}/>{wishlist.length > 0 && <b>{wishlist.length}</b>}</Link><Link to="/cart" aria-label="Cart"><ShoppingBag size={21}/>{cart.length > 0 && <b>{cart.reduce((s, i) => s + i.quantity, 0)}</b>}</Link></>}<Link to={user ? '/profile' : '/login'} aria-label="Account"><UserRound size={21}/></Link>{user && <button className="textbtn signout" onClick={async () => { try {
    await logout();
    nav('/');
}
catch (e) {
    notify(e.message, true);
} }}>Sign out</button>}</div></div></header></>; }
function Footer() { return <footer><div className="wrap footergrid"><div><Brand /><p>Thoughtful essentials for every kind of day.<br />Discover less noise and more good choices.</p></div><div><strong>Explore</strong><Link to="/shop">All products</Link><Link to="/shop?categoryName=Carry">Carry</Link><Link to="/shop?categoryName=Wear">Wear</Link></div><div><strong>Your account</strong><Link to="/profile">Profile</Link><Link to="/orders">Orders</Link><Link to="/wishlist">Wishlist</Link></div><div><strong>Shop with confidence</strong><p>Mock payments only.<br />No real transactions.</p></div></div><div className="wrap footnote">© CALIO · Educational capstone project <span>Good finds, simply.</span></div></footer>; }
function Protected({ children, role }) { const { user, ready } = useStore(), loc = useLocation(); if (!ready)
    return <Loading />; if (!user)
    return <Navigate to="/login" state={{ from: loc.pathname + loc.search }} replace/>; if (role && role !== user.role)
    return <Empty title="Access restricted" text="This page is not available for your account role."/>; return children; }
function Loading() { return <div className="state"><span className="spinner"/>Loading...</div>; }
function Empty({ title = 'Nothing here yet', text = 'Explore the store to get started.', link = '/shop', action = 'Explore shop' }) { return <div className="state"><Package size={42} strokeWidth={1.2}/><h2>{title}</h2><p>{text}</p><Link className="btn" to={link}>{action} <ArrowRight size={17}/></Link></div>; }
function ErrorBox({ message }) { return message ? <div className="errorbox" role="alert">{message}</div> : null; }
function Heading({ eyebrow, title, subtitle }) { return <div className="pageheading"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>; }
function ProductCard({ p }) { const { user, wishlist, toggle, add, notify } = useStore(), nav = useNavigate(), saved = wishlist.some(x => x._id === p._id); const act = async (fn) => { if (!user) {
    nav('/login');
    return;
} if (user.role !== 'Customer') {
    notify('Use a customer account to shop', true);
    return;
} try {
    await fn();
}
catch (e) {
    notify(e.message, true);
} }; return <article className="product"><div className="productpic"><Link to={'/product/' + p._id}><ProductImage src={p.images[0]} alt={p.name}/></Link><span className="producttag">{p.stock === 0 ? 'Sold out' : p.stock <= 5 ? 'Low stock' : 'CALIO pick'}</span><button className={'heart ' + (saved ? 'saved' : '')} aria-label={saved ? 'Remove wishlist item' : 'Save to wishlist'} onClick={() => act(() => toggle(p._id))}><Heart size={19} fill={saved ? 'currentColor' : 'none'}/></button></div><div className="productinfo"><span className="muted small">{p.categoryId?.name || 'CALIO'}</span><Link to={'/product/' + p._id}><h3>{p.name}</h3></Link><div className="between"><strong>{money(p.price)}</strong><button className="round" disabled={!p.stock} aria-label={'Add ' + p.name} onClick={() => p.variants.length > 1 ? nav('/product/' + p._id) : act(() => add(p._id, p.variants[0]))}><ShoppingBag size={18}/></button></div></div></article>; }
function Benefits() { return <div className="benefits"><div><Truck /><span><strong>Easy delivery</strong><small>Free above ₹2,000</small></span></div><div><ShieldCheck /><span><strong>Secure experience</strong><small>Demo checkout, no real payments</small></span></div><div><Package /><span><strong>Track your order</strong><small>Updates from placement to delivery</small></span></div></div>; }


function useLoad(fn, deps = []) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [version, setVersion] = useState(0);
    function reload() { setVersion(v => v + 1); }
    useEffect(() => {
        let active = true;
        setLoading(true);
        setError('');
        async function load() {
            try {
                const result = await fn();
                if (active) setData(result);
            } catch (e) {
                if (active) setError(e.message);
            } finally {
                if (active) setLoading(false);
            }
        }
        load();
        return () => { active = false; };
    }, [...deps, version]);
    return { data, error, loading, reload, setData };
}


function Home() {
    const navigate = useNavigate();
    const [query, setQuery] = useState('');
    const { data, loading, error } = useLoad(async () => {
        const categories = await api('/categories');
        const picks = {};
        const products = [];
        const fallback = [];
        const results = await Promise.all(categories.map(c => api('/products?category=' + c._id)));
        for (let i = 0; i < categories.length; i++) {
            const category = categories[i];
            const result = results[i];
            const photos = result.products.filter(p => p.images[0]?.startsWith('https://'));
            const items = photos.length ? photos : result.products;
            picks[category.name] = items[0];
            products.push(...photos.slice(0, 2));
            fallback.push(...result.products.slice(0, 2));
        }
        return { categories, products: (products.length ? products : fallback).slice(0, 8), picks };
    });
    function search(e) {
        e.preventDefault();
        const q = query.trim();
        navigate(q ? '/shop?search=' + encodeURIComponent(q) : '/shop');
    }
    return <main>
        <section className="hero wrap">
            <div className="herotext">
                <span className="eyebrow"><i /> THE CALIO EDIT · 2026</span>
                <h1>Better things,<br/><em>every day.</em></h1>
                <p>A sharper edit of useful tech, effortless style, thoughtful home picks and travel-ready essentials.</p>
                <form className="hero-search" onSubmit={search}>
                    <Search size={20}/>
                    <input aria-label="Search the store" placeholder="What are you looking for?" value={query} onChange={e => setQuery(e.target.value)}/>
                    <button aria-label="Search products" type="submit"><ArrowRight size={21}/></button>
                </form>
                <div className="actions hero-actions">
                    <Link className="btn" to="/shop">Explore all finds <ArrowRight size={18}/></Link>
                    <Link className="hero-secondary" to="/shop?categoryName=Tech">Browse smart picks <ArrowUpRight size={17}/></Link>
                </div>
            </div>
            <div className="heroart"><span className="hero-pill">THE NEW EVERYDAY</span>
                <span className="hero-word">CALIO</span>
                <Link className="hero-main-art" to="/shop?categoryName=Tech"><ProductImage src={data?.picks?.Tech?.images[0] || data?.products?.[0]?.images[0]} alt={data?.picks?.Tech?.name || "Featured product"} loading="eager"/></Link>
                <Link className="hero-mini-art" to="/shop?categoryName=Wear"><ProductImage src={data?.picks?.Wear?.images[0] || data?.products?.[1]?.images[0]} alt={data?.picks?.Wear?.name || "Featured product"} loading="eager"/></Link>
                <div className="hero-caption"><span>01 / THE DISCOVERY EDIT</span><strong>Find your next favourite.</strong></div>
            </div>
        </section>
        <div className="wrap">
            <Benefits />
            <section className="section">
                <div className="sectionhead"><div><span className="eyebrow">EXPLORE THE STORE</span><h2>Shop by category</h2></div><Link className="textlink" to="/shop">View all <ArrowUpRight size={18}/></Link></div>
                {loading ? <Loading /> : error ? <ErrorBox message={error}/> : <div className="categorygrid">
                    {data.categories.map(c => <Link className="category" to={'/shop?category=' + c._id} key={c._id}>
                        <ProductImage src={data.picks[c.name]?.images[0]} alt={c.name}/>
                        <div><span>{c.name}<small>{({Tech:"Smart essentials", Carry:"Go anywhere", Home:"Live beautifully", Wear:"Own your style"})[c.name] || "Explore collection"}</small></span><ArrowUpRight size={21}/></div>
                    </Link>)}
                </div>}
            </section>
            <section className="section">
                <div className="sectionhead"><div><span className="eyebrow">THE CURATED EDIT</span><h2>The things you’ll love</h2></div><Link className="textlink" to="/shop">Shop all <ArrowUpRight size={18}/></Link></div>
                {loading ? <Loading /> : error ? <ErrorBox message={error}/> : data.products.length ? <div className="productgrid">{data.products.map(p => <ProductCard key={p._id} p={p}/>)}</div> : <Empty title="New products coming soon"/>}
            </section>
        </div>
    </main>;
}

function Shop() {
    const [params, setParams] = useSearchParams(), catName = params.get('categoryName') || '', cat = params.get('category') || '', search = params.get('search') || '', sort = params.get('sort') || 'new', max = params.get('max') || '', stock = params.get('stock') || '', page = params.get('page') || '1';
    const [draft, setDraft] = useState(search);
    useEffect(() => setDraft(search), [search]);
    const cats = useLoad(() => api('/categories'));
    const chosen = cat || cats.data?.find(c => c.name === catName)?._id || '';
    const q = new URLSearchParams({ search, sort, page });
    if (chosen)
        q.set('category', chosen);
    if (max)
        q.set('max', max);
    if (stock)
        q.set('stock', stock);
    const result = useLoad(() => api('/products?' + q), [q.toString()]);
    function update(key, value) { const p = new URLSearchParams(params); if (key === 'category')
        p.delete('categoryName'); if (value)
        p.set(key, value);
    else
        p.delete(key); if (key !== 'page')
        p.delete('page'); setParams(p); }
    return <main className="wrap"><Heading eyebrow="THE COLLECTION" title="Find your favourites." subtitle="Discover essentials that make the little things better."/><div className="shoplayout"><aside className="filters"><h3><SlidersHorizontal size={18}/> Filters</h3><label>Category</label><button className={!chosen && !catName ? 'selected' : ''} onClick={() => update('category', '')}>All products</button>{cats.data?.map(c => <button className={chosen === c._id ? 'selected' : ''} key={c._id} onClick={() => update('category', c._id)}>{c.name}</button>)}<label>Maximum price</label><select value={max} onChange={e => update('max', e.target.value)}><option value="">Any price</option>{[1000, 2000, 3000, 5000].map(x => <option key={x} value={x}>{money(x)}</option>)}</select><label className="check"><input type="checkbox" checked={stock === 'true'} onChange={e => update('stock', e.target.checked ? 'true' : '')}/> In stock only</label><button className="textbtn" onClick={() => setParams({})}>Clear filters</button></aside><div><div className="shopbar"><form className="search" onSubmit={e => { e.preventDefault(); update('search', draft.trim()); }}><input aria-label="Search products" placeholder="Search essentials..." value={draft} onChange={e => setDraft(e.target.value)}/><button aria-label="Search"><Search size={19}/></button></form><select aria-label="Sort products" value={sort} onChange={e => update('sort', e.target.value)}><option value="new">Newest first</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="name">Name A–Z</option></select></div>{result.loading ? <Loading /> : result.error ? <ErrorBox message={result.error}/> : <><p className="muted small">{result.data.total} products found</p>{result.data.products.length ? <div className="productgrid shopgrid">{result.data.products.map(p => <ProductCard p={p} key={p._id}/>)}</div> : <Empty title="No matching products" text="Try another search or filter." link="/shop" action="Clear filters"/>}<div className="pagination"><button disabled={+page <= 1} onClick={() => update('page', String(+page - 1))}>Previous</button><span>Page {result.data.page} of {result.data.pages}</span><button disabled={+page >= result.data.pages} onClick={() => update('page', String(+page + 1))}>Next</button></div></>}</div></div></main>;
}
function Detail() {
    const { id } = useParams(), { user, add, toggle, wishlist, notify } = useStore(), nav = useNavigate();
    const { data: p, loading, error } = useLoad(() => api('/products/' + id), [id]);
    const [image, setImage] = useState(0), [variant, setVariant] = useState(''), [qty, setQty] = useState(1), [busy, setBusy] = useState(false);
    useEffect(() => { setImage(0); setVariant(p?.variants[0] || ''); setQty(1); }, [p?._id]);
    async function act(fn) { if (!user)
        return nav('/login', { state: { from: '/product/' + id } }); if (user.role !== 'Customer')
        return notify('Use a customer account to shop', true); setBusy(true); try {
        await fn();
    }
    catch (e) {
        notify(e.message, true);
    }
    finally {
        setBusy(false);
    } }
    if (loading)
        return <Loading />;
    if (error)
        return <main className="wrap"><ErrorBox message={error}/></main>;
    return <main className="wrap"><p className="breadcrumbs"><Link to="/">Home</Link> / <Link to="/shop">Shop</Link> / {p.name}</p><div className="detailgrid"><div><ProductImage className="detailimage" src={p.images[image]} alt={p.name}/><div className="thumbs">{p.images.map((src, i) => <button className={i === image ? 'active' : ''} key={i} onClick={() => setImage(i)}><ProductImage src={src} alt={'View ' + (i + 1)}/></button>)}</div></div><div className="detailcopy"><span className="eyebrow">SHOPVERSE / {p.categoryId?.name}</span><h1>{p.name}</h1><p className="price">{money(p.price)}</p><p className="muted">{p.description}</p><p className={'stock ' + (!p.stock ? 'out' : '')}>{p.stock ? `${p.stock} available` : 'Out of stock'}</p><label>Choose variant</label><div className="variants">{p.variants.map(v => <button key={v} className={v === variant ? 'active' : ''} onClick={() => setVariant(v)}>{v}</button>)}</div><label>Quantity</label><div className="qty"><button disabled={qty <= 1} onClick={() => setQty(qty - 1)}>−</button><span>{qty}</span><button disabled={qty >= Math.min(99, p.stock)} onClick={() => setQty(qty + 1)}>+</button></div><div className="actions"><button className="btn" disabled={busy || !p.stock} onClick={() => act(() => add(p._id, variant, qty))}>Add to cart <ArrowRight size={18}/></button><button className="outline" disabled={busy} onClick={() => act(() => toggle(p._id))} aria-label="Toggle wishlist"><Heart fill={wishlist.some(x => x._id === p._id) ? 'currentColor' : 'none'}/></button></div><Link className="textlink detail-cart" to="/cart">View shopping cart <ArrowRight size={17}/></Link><Benefits /></div></div></main>;
}

function Auth({ register = false }) { const { login, user, notify } = useStore(), nav = useNavigate(), loc = useLocation(); const [form, setForm] = useState({ name: '', email: '', password: '' }), [error, setError] = useState(''), [busy, setBusy] = useState(false); useEffect(() => { setError(''); }, [register]); async function submit(e) { e.preventDefault(); setBusy(true); setError(''); try {
    const u = await login(register ? 'register' : 'login', form);
    notify(register ? 'Welcome to CALIO' : 'Welcome back');
    nav(u.role === 'Admin' ? '/admin' : loc.state?.from || '/shop', { replace: true });
}
catch (e) {
    setError(e.message);
}
finally {
    setBusy(false);
}
}
if (user)
    return <Navigate to="/shop" replace />;
return <main className="wrap authlayout"><section className="authart"><span className="eyebrow">CALIO MEMBERS</span><div><h2>{register ? 'Start your edit.' : 'Welcome back.'}</h2><p>Useful finds for everyday life.</p></div><span className="auth-orbit" aria-hidden="true">C</span></section><section className="authform"><span className="eyebrow">{register ? 'CREATE ACCOUNT' : 'MEMBER SIGN IN'}</span><h1>{register ? 'Join CALIO' : 'Sign in'}</h1><p>{register ? 'Create a customer account to save finds and place orders.' : 'Enter your details to continue shopping.'}</p><ErrorBox message={error}/><form className="form" onSubmit={submit}>{register && <label>Name<input required minLength={2} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}/></label>}<label>Email<input required type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })}/></label><label>Password<input required type="password" minLength={register ? 6 : 1} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })}/></label><button className="btn" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button></form><p>{register ? 'Already have an account?' : 'New to CALIO?'} <Link className="under" to={register ? '/login' : '/register'}>{register ? 'Sign in' : 'Create account'}</Link></p>{!register && <div className="demobox"><strong>Demo sign-in</strong><p>Use the customer account for shopping.</p><button type="button" className="outline" onClick={() => { setForm({ name: '', email: 'customer@atelier.demo', password: 'CustomerDemo@123' }); }}>Fill demo login</button></div>}</section></main>;
}
const initialAddress = { label: 'Home', recipient: '', phone: '', street: '', city: '', state: '', pin: '' };
function AddressForm({ onSaved }) { const { user, setUser, notify } = useStore(); const [form, setForm] = useState({ ...initialAddress, recipient: user.name }), [busy, setBusy] = useState(false), [error, setError] = useState(''); async function submit(e) { e.preventDefault(); setError(''); setBusy(true); try {
    const u = await api('/auth/addresses', { method: 'POST', body: form });
    setUser(u);
    setForm({ ...initialAddress, recipient: user.name });
    notify('Address saved');
    onSaved?.(u.addresses.at(-1)._id);
}
catch (e) {
    setError(e.message);
}
finally {
    setBusy(false);
} } return <form className="form" onSubmit={submit}><ErrorBox message={error}/><div className="formgrid">{Object.entries(form).map(([key, val]) => <label key={key} className={key === 'street' ? 'wide' : ''}>{({ pin: 'PIN code', recipient: 'Recipient name', street: 'Street / house number' })[key] || key[0].toUpperCase() + key.slice(1)}<input required value={val} maxLength={key === 'street' ? 250 : key === 'phone' ? 10 : key === 'pin' ? 6 : 80} pattern={key === 'phone' ? '[0-9]{10}' : key === 'pin' ? '[0-9]{6}' : undefined} onChange={e => setForm({ ...form, [key]: e.target.value })}/></label>)}</div><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save address'}</button></form>; }
function AddressText({ a }) { return <><strong>{a.label} · {a.recipient}</strong><p>{a.street}, {a.city}, {a.state} {a.pin}<br />{a.phone}</p></>; }
function Profile() { const { user, setUser, notify, logout } = useStore(), nav = useNavigate(), [name, setName] = useState(user.name), [error, setError] = useState(''), [busy, setBusy] = useState(false); async function save(e) { e.preventDefault(); setBusy(true); setError(''); try {
    setUser(await api('/auth/profile', { method: 'PATCH', body: { name } }));
    notify('Profile updated');
}
catch (e) {
    setError(e.message);
}
finally {
    setBusy(false);
} } async function remove(id) { if (!confirm('Remove this saved address?'))
    return; try {
    setUser(await api('/auth/addresses/' + id, { method: 'DELETE' }));
    notify('Address removed');
}
catch (e) {
    notify(e.message, true);
} } return <main className="wrap"><Heading eyebrow="YOUR ACCOUNT" title={'Hello, ' + user.name + '.'} subtitle="Manage your personal details and saved addresses."/><div className="accountlayout"><aside className="panel accountnav"><Link to="/profile"><UserRound /> Profile</Link>{user.role === 'Customer' ? <><Link to="/orders"><Package /> My orders</Link><Link to="/wishlist"><Heart /> Wishlist</Link></> : <Link to="/admin"><Package /> Admin dashboard</Link>}</aside><div className="stack"><section className="panel"><h2>Personal details</h2><ErrorBox message={error}/><form className="form" onSubmit={save}><label>Name<input required minLength={2} value={name} onChange={e => setName(e.target.value)}/></label><label>Email<input value={user.email} disabled/></label><p className="muted">Role: {user.role}</p><button type="button" className="outline" onClick={async () => { try {
    await logout();
    nav('/');
}
catch (e) {
    notify(e.message, true);
} }}>Sign out</button><button className="btn" disabled={busy}>Save changes</button></form></section>{user.role === 'Customer' && <section className="panel"><h2><MapPin size={20}/> Saved addresses</h2>{user.addresses.map(a => <div className="address" key={a._id}><AddressText a={a}/><button className="textbtn danger" onClick={() => remove(a._id)}>Remove</button></div>)}<h3>Add an address</h3><AddressForm /></section>}</div></div></main>; }

const subtotal = items => items.reduce((s, i) => s + (i.productId?.price || 0) * i.quantity, 0);
const shipping = n => n >= 2000 || n === 0 ? 0 : 99;
function Summary({ items, children }) { const sub = subtotal(items); return <aside className="panel summary"><h2>Order summary</h2><div className="between"><span>Subtotal</span><strong>{money(sub)}</strong></div><div className="between"><span>Shipping</span><strong>{shipping(sub) ? money(shipping(sub)) : 'Free'}</strong></div><div className="between total"><span>Total</span><strong>{money(sub + shipping(sub))}</strong></div>{children}<p className="muted small">All prices in INR. No real payments are collected.</p></aside>; }
function Cart() { const { cart, change, notify } = useStore(), [busy, setBusy] = useState(''); async function update(i, n) { if (n === 0 && !confirm('Remove this item from your bag?'))
    return; setBusy(i); try {
    await change(i, n);
}
catch (e) {
    notify(e.message, true);
}
finally {
    setBusy('');
} } return <main className="wrap"><Heading eyebrow="YOUR CART" title="Your shopping cart." subtitle={`${cart.reduce((s, i) => s + i.quantity, 0)} items in your shopping cart`}/>{!cart.length ? <Empty title="Your cart is empty"/> : <div className="checkoutlayout"><div className="stack">{cart.map(i => <article className="cartrow" key={i._id}><ProductImage src={i.productId?.images[0]} alt={i.productId?.name || 'Unavailable product'}/><div><h3>{i.productId ? <Link to={'/product/' + i.productId._id}>{i.productId.name}</Link> : 'Unavailable product'}</h3><p className="muted">{i.variant} · {money(i.productId?.price)}</p>{(!i.productId || i.productId.status !== 'Active') && <p className="danger">Remove this unavailable item</p>}<div className="qty"><button disabled={busy === i._id || i.quantity <= 1 || !i.productId} onClick={() => update(i._id, i.quantity - 1)}>−</button><span>{i.quantity}</span><button disabled={busy === i._id || !i.productId || i.quantity >= Math.min(99, i.productId.stock)} onClick={() => update(i._id, i.quantity + 1)}>+</button></div></div><div className="cartend"><strong>{money((i.productId?.price || 0) * i.quantity)}</strong><button className="icon danger" disabled={busy === i._id} onClick={() => update(i._id, 0)} aria-label="Remove item"><Trash2 size={18}/></button></div></article>)}<Link className="textlink" to="/shop">← Continue shopping</Link></div><Summary items={cart}><Link className="btn" to="/checkout">Proceed to payment <ArrowRight size={19}/></Link></Summary></div>}</main>; }
function Wishlist() { const { wishlist } = useStore(); return <main className="wrap"><Heading eyebrow="SAVED FOR LATER" title="Your favourites." subtitle="Keep the things you love in one place."/>{wishlist.length ? <div className="productgrid">{wishlist.map(p => <ProductCard p={p} key={p._id}/>)}</div> : <Empty title="Your wishlist is empty"/>}</main>; }
const paymentOptions = [
    { id: 'UPI', icon: '↗', title: 'UPI', detail: 'Simulate an instant UPI payment' },
    { id: 'Card', icon: '▤', title: 'Credit / debit card', detail: 'Simulate a card payment' },
    { id: 'Wallet', icon: '◈', title: 'Digital wallet', detail: 'Simulate a wallet payment' },
    { id: 'Net Banking', icon: '▥', title: 'Net banking', detail: 'Simulate an online bank payment' }
];
function Checkout() {
    const { user, cart, setCart, notify } = useStore(), nav = useNavigate();
    const [selected, setSelected] = useState(user.addresses[0]?._id || '');
    const [show, setShow] = useState(!user.addresses.length);
    const [method, setMethod] = useState('UPI');
    const [payment, setPayment] = useState('mock-success');
    const [busy, setBusy] = useState(false), [error, setError] = useState('');
    const total = subtotal(cart) + shipping(subtotal(cart));
    async function place() {
        if (!selected || busy || !cart.length) return;
        setBusy(true); setError('');
        try {
            const order = await api('/orders', { method: 'POST', body: { addressId: selected, payment, paymentMethod: method } });
            setCart([]);
            notify('Demo payment successful. Order placed!');
            nav('/orders/' + order._id, { state: { placed: true }, replace: true });
        } catch (e) { setError(e.message); notify(e.message, true); }
        finally { setBusy(false); }
    }
    return <main className="wrap checkout-page">
        <Heading eyebrow="CALIO / CHECKOUT" title="One step closer." subtitle="Choose a delivery address, select a payment method and confirm your order."/>
        <div className="checkout-steps"><Link to="/cart"><span>01</span> Cart</Link><i/><div className="current"><span>02</span> Address & payment</div><i/><div><span>03</span> Confirmation</div></div>
        {!cart.length ? <Empty title="Your cart is empty"/> : <div className="checkoutlayout"><div className="stack">
            <section className="panel checkout-panel"><div className="checkout-title"><span>01</span><div><h2>Delivery address</h2><p className="muted small">Where should we deliver your order?</p></div></div>
                {user.addresses.map(a => <label className={'address selectable ' + (selected === a._id ? 'chosen' : '')} key={a._id}><input type="radio" name="address" disabled={busy} checked={selected === a._id} onChange={() => setSelected(a._id)}/><div><AddressText a={a}/></div></label>)}
                <button className="outline address-add" disabled={busy} onClick={() => setShow(!show)}>{show ? 'Hide address form' : '+ Add new address'}</button>
                {show && <AddressForm onSaved={id => { setSelected(id); setShow(false); }}/>}
            </section>
            <section className="panel checkout-panel"><div className="checkout-title"><span>02</span><div><h2>Payment method</h2><p className="muted small">Choose how you would like to pay.</p></div></div>
                <div className="payment-methods">{paymentOptions.map(p => <label className={'pay-option ' + (method === p.id ? 'pay-selected' : '')} key={p.id}><span className="pay-icon">{p.icon}</span><span><strong>{p.title}</strong><small>{p.detail}</small></span><input type="radio" name="payment-method" disabled={busy} checked={method === p.id} onChange={() => setMethod(p.id)}/></label>)}</div>
                <div className="payment-demo"><ShieldCheck size={22}/><div><strong>Demo payment only</strong><p>No money is charged. Never enter real card, UPI, bank or wallet credentials.</p></div></div>
                <label className="payment-test">Simulation result<select disabled={busy} value={payment} onChange={e => setPayment(e.target.value)}><option value="mock-success">Successful payment</option><option value="mock-failed">Failed payment (test)</option></select></label>
            </section>
            <ErrorBox message={error}/>
        </div><Summary items={cart}><div className="pay-summary"><span>Selected method</span><strong>{method}</strong></div><button className="btn pay-now" disabled={!selected || busy} onClick={place}>{busy ? 'Processing demo payment…' : 'Pay ' + money(total) + ' (demo)'} <ArrowRight size={19}/></button><Link className="textlink back-cart" to="/cart">← Return to cart</Link></Summary></div>}
    </main>;
}
function useOrderUpdates(reload, key = '') { useEffect(() => { const socket = io(import.meta.env.VITE_SOCKET_URL || undefined, { auth: cb => cb({ token }) }); socket.on('orderChanged', reload); return () => socket.disconnect(); }, [key]); }
function Orders() { const { data, loading, error, reload } = useLoad(() => api('/orders/mine')); useOrderUpdates(reload); return <main className="wrap"><Heading eyebrow="ORDER HISTORY" title="Your orders." subtitle="Follow your purchases from our store to your doorstep."/>{loading ? <Loading /> : error ? <ErrorBox message={error}/> : !data.length ? <Empty title="No orders yet"/> : <div className="stack">{data.map(o => <Link className="panel ordercard" key={o._id} to={'/orders/' + o._id}><div><span className="eyebrow">ORDER #{o._id.slice(-8).toUpperCase()}</span><h3>{new Date(o.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</h3><p className="muted">{o.itemsSnapshot.length} product lines · {money(o.total)}</p></div><span className={'status ' + o.orderStatus.toLowerCase()}>{o.orderStatus}</span><ArrowRight size={20}/></Link>)}</div>}</main>; }
function OrderDetail() { const location = useLocation(); const { id } = useParams(), { user } = useStore(), { data: o, loading, error, reload } = useLoad(() => api('/orders/' + id), [id]); useOrderUpdates(reload, id); if (loading)
    return <Loading />; if (error)
    return <main className="wrap"><ErrorBox message={error}/></main>; const steps = ['Placed', 'Confirmed', 'Shipped', 'Delivered']; return <main className="wrap"><Heading eyebrow={'ORDER #' + o._id.slice(-8).toUpperCase()} title={o.orderStatus === 'Cancelled' ? 'Order cancelled.' : 'Order ' + o.orderStatus.toLowerCase() + '.'} subtitle={o.paymentStatus + ' · ' + new Date(o.createdAt).toLocaleString('en-IN')}/>{location.state?.placed && <div className="order-success"><CheckCircle size={32}/><div><strong>Thank you for shopping with Shopverse!</strong><p>Your simulated payment was successful and your order has been placed.</p></div></div>}<div className="checkoutlayout"><div className="stack"><section className="panel"><h2><Truck size={21}/> Track your order</h2>{o.orderStatus === 'Cancelled' ? <p className="danger">This order has been cancelled. Mock payment refunded.</p> : <div className="timeline">{steps.map((s, i) => <div className={i <= steps.indexOf(o.orderStatus) ? 'done' : ''} key={s}><CheckCircle size={22}/><strong>{s}</strong></div>)}</div>}<div className="history">{o.history.map((h, i) => <p key={i}>{h.status} <span>{new Date(h.at).toLocaleString('en-IN')}</span></p>)}</div><button className="outline" onClick={reload}>Refresh status</button></section><section className="panel"><h2>Items ordered</h2>{o.itemsSnapshot.map(i => <div className="orderitem" key={i._id}><ProductImage src={i.image} alt={i.name}/><div><strong>{i.name}</strong><p className="muted">{i.variant} × {i.quantity}</p></div><strong>{money(i.price * i.quantity)}</strong></div>)}</section></div><aside className="panel summary"><h2>Delivery & payment</h2><AddressText a={o.addressSnapshot}/><div className="between"><span>Payment method</span><strong>{o.paymentMethod || "Demo payment"}</strong></div><div className="between"><span>Payment status</span><strong>{o.paymentStatus}</strong></div><div className="between"><span>Subtotal</span><strong>{money(o.subtotal)}</strong></div><div className="between"><span>Shipping</span><strong>{money(o.shipping)}</strong></div><div className="between total"><span>Total</span><strong>{money(o.total)}</strong></div><Link className="btn" to={user.role === 'Admin' ? '/admin/orders' : '/orders'}>Back to orders</Link></aside></div></main>; }

function AdminLayout({ children }) { return <main className="wrap"><Heading eyebrow="SHOPVERSE / STORE MANAGEMENT" title="Admin studio." subtitle="Manage your products, inventory and customer orders."/><div className="adminlayout"><aside className="adminnav"><span className="eyebrow">WORKSPACE</span>{[['/admin', 'Overview', LayoutDashboard], ['/admin/products', 'Products', Package], ['/admin/categories', 'Categories', Layers], ['/admin/orders', 'Orders', ShoppingBag]].map(([to, label, Icon]) => <NavLink end={to === '/admin'} to={to} key={to}><Icon size={19}/>{label}</NavLink>)}</aside><div className="admincontent">{children}</div></div></main>; }
function Dashboard() { const { data, loading, error, reload } = useLoad(() => api('/admin/stats')); useOrderUpdates(reload); if (loading)
    return <Loading />; if (error)
    return <ErrorBox message={error}/>; return <><div className="metrics">{[['Mock sales', money(data.revenue), IndianRupee], ['Orders', data.orders, ShoppingBag], ['Active products', data.products, Package], ['Customers', data.customers, Users]].map(([label, value, Icon]) => <div className="metric" key={label}><Icon size={22}/><span>{label}</span><strong>{value}</strong></div>)}</div><div className="dashgrid"><section className="panel"><h2>Order distribution</h2>{data.byStatus.length ? data.byStatus.map(s => <div className="barrow" key={s._id}><div className="between"><span>{s._id}</span><strong>{s.count}</strong></div><div className="bartrack"><div style={{ width: (s.count / data.orders * 100) + '%' }}/></div></div>) : <p className="muted">Orders will appear here when customers check out.</p>}</section><section className="panel"><h2>Low stock alerts</h2>{data.lowStock.length ? data.lowStock.map(p => <div className="between alertrow" key={p._id}><Link to={'/admin/products/' + p._id}>{p.name}</Link><span className="status cancelled">{p.stock} left</span></div>) : <p>No low stock products.</p>}<Link className="textlink" to="/admin/products">Manage inventory <ArrowUpRight size={16}/></Link></section></div></>; }
function Products() { const { data, loading, error, reload } = useLoad(() => api('/products/admin')), { notify } = useStore(), [search, setSearch] = useState(''); async function remove(p) { if (!confirm('Delete ' + p.name + '? Existing order snapshots will be preserved.'))
    return; try {
    await api('/products/' + p._id, { method: 'DELETE' });
    notify('Product deleted');
    reload();
}
catch (e) {
    notify(e.message, true);
} } return <section className="panel"><div className="sectionhead"><h2>Products</h2><Link className="btn" to="/admin/products/new"><Plus size={17}/> Add product</Link></div><input className="full" placeholder="Search inventory" value={search} onChange={e => setSearch(e.target.value)}/>{loading ? <Loading /> : error ? <ErrorBox message={error}/> : <div className="tablewrap"><table><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th>Actions</th></tr></thead><tbody>{data.filter(p => p.name.toLowerCase().includes(search.toLowerCase())).map(p => <tr key={p._id}><td><div className="tableproduct"><ProductImage src={p.images[0]} alt=""/>{p.name}</div></td><td>{p.categoryId?.name}</td><td>{money(p.price)}</td><td>{p.stock}</td><td>{p.status}</td><td><div className="actions"><Link aria-label="Edit product" className="icon" to={'/admin/products/' + p._id}><Pencil size={17}/></Link><button className="icon danger" aria-label="Delete product" onClick={() => remove(p)}><Trash2 size={17}/></button></div></td></tr>)}</tbody></table></div>}</section>; }
const blank = { name: '', description: '', price: '', stock: '', categoryId: '', images: '/products/tote.svg', variants: 'Standard', status: 'Active' };
function ProductForm() { const { id } = useParams(), editing = !!id, nav = useNavigate(), { notify } = useStore(); const cats = useLoad(() => api('/categories')); const [form, setForm] = useState(blank), [error, setError] = useState(''), [loading, setLoading] = useState(editing), [busy, setBusy] = useState(false); useEffect(() => { if (!editing) {
    setForm(blank);
    setLoading(false);
    return;
} setLoading(true); api('/products/admin').then(ps => { const p = ps.find(x => x._id === id); if (!p)
    throw new Error('Product not found'); setForm({ ...p, categoryId: p.categoryId?._id || '', images: p.images.join(', '), variants: p.variants.join(', ') }); }).catch(e => setError(e.message)).finally(() => setLoading(false)); }, [id]); async function submit(e) { e.preventDefault(); setBusy(true); setError(''); try {
    await api('/products' + (editing ? '/' + id : ''), { method: editing ? 'PUT' : 'POST', body: { ...form, price: Number(form.price), stock: Number(form.stock), images: form.images.split(',').map(x => x.trim()).filter(Boolean), variants: form.variants.split(',').map(x => x.trim()).filter(Boolean) } });
    notify('Product saved');
    nav('/admin/products');
}
catch (e) {
    setError(e.message);
}
finally {
    setBusy(false);
} } if (loading || cats.loading)
    return <Loading />; return <section className="panel"><h2>{editing ? 'Edit' : 'Add'} product</h2><ErrorBox message={error || cats.error}/><form className="form" onSubmit={submit}><div className="formgrid">{['name', 'price', 'stock'].map(k => <label key={k}>{k}<input type={k === 'name' ? 'text' : 'number'} min={k === 'price' ? 1 : 0} step="1" required value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })}/></label>)}<label>Category<select required value={form.categoryId} onChange={e => setForm({ ...form, categoryId: e.target.value })}><option value="">Select category</option>{cats.data?.map(c => <option value={c._id} key={c._id}>{c.name}</option>)}</select></label><label className="wide">Description<textarea required minLength={5} rows={4} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })}/></label><label className="wide">Image URLs (comma separated)<input required value={form.images} onChange={e => setForm({ ...form, images: e.target.value })}/><small>Use /products/tote.svg or an HTTPS image URL.</small></label><label className="wide">Variants (comma separated)<input required value={form.variants} onChange={e => setForm({ ...form, variants: e.target.value })}/></label><label>Status<select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}><option>Active</option><option>Archived</option></select></label></div><div className="actions"><button className="btn" disabled={busy}>Save product</button><Link className="outline" to="/admin/products">Cancel</Link></div></form></section>; }
function Categories() { const { data, loading, error, reload } = useLoad(() => api('/categories')), { notify } = useStore(), [name, setName] = useState(''), [edit, setEdit] = useState(''), [busy, setBusy] = useState(false); async function submit(e) { e.preventDefault(); setBusy(true); try {
    await api('/categories' + (edit ? '/' + edit : ''), { method: edit ? 'PUT' : 'POST', body: { name } });
    setName('');
    setEdit('');
    notify('Category saved');
    reload();
}
catch (e) {
    notify(e.message, true);
}
finally {
    setBusy(false);
} } async function remove(c) { if (!confirm('Delete category ' + c.name + '?'))
    return; try {
    await api('/categories/' + c._id, { method: 'DELETE' });
    reload();
    notify('Category removed');
}
catch (e) {
    notify(e.message, true);
} } return <section className="panel"><h2>Categories</h2><form className="actions categoryform" onSubmit={submit}><input required minLength={2} placeholder="Category name" value={name} onChange={e => setName(e.target.value)}/><button className="btn" disabled={busy}>{edit ? 'Update' : 'Add category'}</button>{edit && <button type="button" className="outline" onClick={() => { setEdit(''); setName(''); }}>Cancel</button>}</form>{loading ? <Loading /> : error ? <ErrorBox message={error}/> : data.map(c => <div className="between alertrow" key={c._id}><div><strong>{c.name}</strong><p className="muted small">/{c.slug}</p></div><div className="actions"><button className="icon" aria-label="Edit category" onClick={() => { setName(c.name); setEdit(c._id); }}><Pencil size={17}/></button><button className="icon danger" aria-label="Delete category" onClick={() => remove(c)}><Trash2 size={17}/></button></div></div>)}</section>; }
const next = { Placed: ['Confirmed', 'Cancelled'], Confirmed: ['Shipped', 'Cancelled'], Shipped: ['Delivered'], Delivered: [], Cancelled: [] };
function AdminOrders() { const { data, loading, error, reload } = useLoad(() => api('/admin/orders')), { notify } = useStore(), [busy, setBusy] = useState(''); useOrderUpdates(reload); async function status(o, s) { if (!s)
    return; if (!confirm('Change order status to ' + s + '?'))
    return; setBusy(o._id); try {
    await api('/admin/orders/' + o._id, { method: 'PATCH', body: { status: s } });
    notify('Order updated');
    reload();
}
catch (e) {
    notify(e.message, true);
}
finally {
    setBusy('');
} } return <section className="panel"><h2>Order management</h2>{loading ? <Loading /> : error ? <ErrorBox message={error}/> : !data.length ? <p className="muted">No orders have been placed yet.</p> : <div className="tablewrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th><th>Update</th></tr></thead><tbody>{data.map(o => <tr key={o._id}><td><Link className="under" to={'/orders/' + o._id}>#{o._id.slice(-8)}</Link></td><td>{o.userId?.name || 'Customer'}<br /><small>{o.userId?.email}</small></td><td>{money(o.total)}</td><td><span className={'status ' + o.orderStatus.toLowerCase()}>{o.orderStatus}</span></td><td>{next[o.orderStatus].length ? <select aria-label="Update order status" disabled={busy === o._id} value="" onChange={e => status(o, e.target.value)}><option value="">Choose status</option>{next[o.orderStatus].map(s => <option key={s}>{s}</option>)}</select> : 'Complete'}</td></tr>)}</tbody></table></div>}</section>; }

function App() { const loc = useLocation(); useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]); const customer = element => <Protected role="Customer">{element}</Protected>, admin = element => <Protected role="Admin"><AdminLayout>{element}</AdminLayout></Protected>; return <><Header /><div className="body"><Routes><Route path="/" element={<Home />}/><Route path="/shop" element={<Shop />}/><Route path="/product/:id" element={<Detail />}/><Route path="/login" element={<Auth />}/><Route path="/register" element={<Auth register/>}/><Route path="/profile" element={<Protected><Profile /></Protected>}/><Route path="/cart" element={customer(<Cart />)}/><Route path="/wishlist" element={customer(<Wishlist />)}/><Route path="/checkout" element={customer(<Checkout />)}/><Route path="/orders" element={customer(<Orders />)}/><Route path="/orders/:id" element={<Protected><OrderDetail /></Protected>}/><Route path="/admin" element={admin(<Dashboard />)}/><Route path="/admin/products" element={admin(<Products />)}/><Route path="/admin/products/new" element={admin(<ProductForm />)}/><Route path="/admin/products/:id" element={admin(<ProductForm />)}/><Route path="/admin/categories" element={admin(<Categories />)}/><Route path="/admin/orders" element={admin(<AdminOrders />)}/><Route path="*" element={<Empty title="Page not found" text="This page doesn't exist." link="/" action="Back home"/>}/></Routes></div><Footer /></>; }
createRoot(document.getElementById('root')).render(<BrowserRouter><StoreProvider><App /></StoreProvider></BrowserRouter>);