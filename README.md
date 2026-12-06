# CALIO — Good finds, simply.
## Short MVC edition
The React UI, CSS, HTML, product artwork, MongoDB field names and all API URLs are unchanged from the Easy MVC project. Product schema validation now handles common form checks. The backend is still four files. The optional product importer and sketch seeding are no longer part of the server; the importer is supplied separately if needed. Your current product catalogue remains in MongoDB, not in these project files.

## Live deployment
- Storefront: https://calio-store.vercel.app
- API health: https://shopverse-backend-u14r.onrender.com/api/health

## Project documentation
- [Download the project documentation (PDF)](docs/CALIO_Project_Documentation.pdf)

## Project video
- [Watch the narrated project walkthrough (MP4)](docs/CALIO_Project_Video.mp4)

## Run in VS Code (Windows CMD)
1. Stop the older frontend and backend (Ctrl+C). Extract the ZIP into its own folder, and open the folder containing package.json in VS Code.
2. If you have a custom database connection or want to retain the previous JWT key, copy your old .env file into the new folder. Otherwise setup creates .env with the default local database atelier_shop. Never publish .env.
3. Ensure MongoDB Community Server is running. If stopped, use `net start MongoDB` in an Administrator CMD. You do not need to run that command every time.
4. Run these commands in the first terminal:

```cmd
npm i
npm run setup
npm run server
```

5. In the second terminal in the same project folder run `npm run dev`. Open http://localhost:5173. Backend health: http://localhost:5000/api/health.

`npm run setup` creates the .env and generates a secure JWT secret when needed. Normal backend startup also creates or repairs missing/placeholder JWT configuration; setup additionally creates missing accounts and default categories. It creates missing demo accounts and default categories without resetting products or existing users. `npm run seed` is an alias for setup, not for product insertion. Demo users retain their existing passwords. Default logins: admin@atelier.demo / AdminDemo@123, customer@atelier.demo / CustomerDemo@123.

### Products
If you already have products in atelier_shop, skip the import. The application will display your existing data. Check with `mongosh`, `use atelier_shop`, `db.products.countDocuments()`.
If you need the original 250-product import, download the separate `shopverse-import.mjs` script supplied with this edition, copy it next to package.json (not into server/), stop the backend, and run `node shopverse-import.mjs` after setup. It uses the same catalogue batch marker, checks accessible HTTPS raster images and resumes a partial import. Remove that temporary script afterwards if desired. The npm run products and seed:illustrations commands have deliberately been removed from this edition. Source availability and image reuse rights vary; internet is needed for these images. The original sources are DummyJSON (https://dummyjson.com/docs/products), Kolzsticks (https://github.com/Kolzsticks/Free-Ecommerce-Products-Api), Fake Store API (https://fakestoreapi.com/) and Livostyle (https://github.com/arturayupov/womens-fashion-catalog-open-data). Demo prices are not live prices. The standalone importer is optional, not part of the running server.

### Backend study guide
- server.js: Express startup, initial setup, connection, Socket.IO. No catalogue-import algorithm in the server.
- models.js: unchanged Mongoose schemas and database connection.
- controllers.js: shared create/update handler for products and categories, shared profile/address and wishlist handlers, straightforward cart logic, session management and checkout. The withStock helper handles both inventory reservations and cancellation rollback.
- routes.js: explicit REST routes, JWT middleware, role checks, centralized errors and a small serialized write helper for the local demo.

No real payment is taken. The application is a local, single-server classroom demo; checkout uses stock checks and compensating writes, not a full distributed transaction. Do not publish it with default demo credentials. Attribute assistance and learn the code before submitting.

## Code comparison
The previous Easy MVC backend contained 533 physical lines; this edition contains 491 (42 fewer). These counts include comments and blank lines. All 31 REST route method/path pairs, the four backend files and the unchanged React frontend are retained. This is a modest readability refactor, not the earlier estimated 300–350-line rewrite. Syntax and route compatibility are checked, but real MongoDB and browser testing must be performed locally.

## 2. Demonstration sequence
1. Admin sign in → Overview → Categories → add a category → Products → add or edit a product (price in whole rupees, stock, category, images and variants).
2. Sign out. Register a customer or use demo customer. Browse Shop; search, category filter, price filter, stock filter, sort. Open product gallery and select variant.
3. Save to wishlist; add to cart; change quantity. Refresh and confirm the cart remains in MongoDB.
4. Checkout: use dummy address (e.g. Demo User, 9999999999, 10 Demo Street, Delhi, Delhi, 110001). Test failed mock payment (no order), then successful payment with UPI, Card, Wallet or Net Banking. Server recomputes totals, decreases stock and clears cart.
5. Open My orders / order details. Sign in as admin in a separate browser profile or private window; update order to Confirmed → Shipped → Delivered. Customer receives Socket.IO update and may refresh manually.
6. Demonstrate cancellation from Placed or Confirmed (stock restored for existing products, payment marked mock refunded). Show admin dashboard totals, stock and order distribution.
7. Test RBAC in Postman: customer token calling /api/admin/stats returns 403. No token on /api/cart returns 401.

## 3. Architecture and syllabus mapping
React pages → fetch service → Express routes → authentication/role middleware → controller → Mongoose models → MongoDB. EventEmitter emits order changes; Socket.IO notifies authenticated user/admin rooms. The browser fetches authoritative order details through REST.

| Lecture topics | Actual project use |
|---|---|
| 1–8 Backend, HTTP, Node/NPM, modules, core modules, CLI, API testing | package.json, ES imports, node:http, node:crypto, process.env, node --watch, Postman collection |
| 9–18 Express, CRUD, req/res, MVC, routing, middleware, error handling | server.js, routes, controllers, models, logger, auth, role, errorHandler |
| 19–28 MongoDB, queries, aggregation, indexes, Mongoose | Mongoose schemas, populate, find, findOne, updateOne, delete, $match, $group, indexes, schema validation |
| 29–37 env/dotenv, authentication/authorization, bcrypt, JWT, access/refresh tokens, protected routes, RBAC | controllers.js, routes.js, .env.example, protected React routes |
| 38–40 EventEmitter, WebSockets, Socket.IO | controllers.js (EventEmitter), server.js (HTTP server), authenticated Socket.IO order rooms; Socket.IO may negotiate WebSocket or polling |
SQL vs NoSQL is a theory topic; the actual project uses MongoDB (NoSQL). bcryptjs is a JS implementation of bcrypt and avoids native build issues on Windows. No real payment gateway or optional reviews/seller role included.

## 4. Database model overview
- User: name, unique email, passwordHash (bcrypt), role, embedded saved addresses, hashed refresh token, session version, expiry.
- Category: unique name and slug.
- Product: name, price, description, image URLs, categoryId reference, stock, variants, status; category + price index.
- Cart: unique userId reference; embedded item productId, variant and quantity.
- Wishlist: unique userId reference and array of product references.
- Order: userId reference, address and item snapshots, subtotal, shipping, total, mock payment method and status, order status and history. Snapshots preserve history after inventory edits/deletion.
Addresses are embedded in User rather than a separate collection. Stock is shared across product variants. Shipping is ₹99 below ₹2,000, free at or above ₹2,000. No separate tax applied in the demo.

## 5. REST API reference
Base: `http://localhost:5000/api`. JSON body. Protected calls use `Authorization: Bearer <accessToken>`. Customer ownership checks use req.user, never a userId from the request body.

| Method + endpoint | Role | Purpose |
|---|---|---|
| GET /health | Public | Server health |
| POST /auth/register | Public | name, email, password; always Customer |
| POST /auth/login | Public | email, password; returns access token + user |
| POST /auth/refresh | Refresh cookie | Get new access token |
| POST /auth/logout | Refresh cookie | Invalidate session and clear cookie |
| GET /auth/profile | Signed in | Read profile |
| PATCH /auth/profile | Signed in | Update name |
| POST /auth/addresses | Signed in | Save address |
| DELETE /auth/addresses/:id | Signed in | Remove own address |
| GET /categories | Public | List categories |
| POST /categories | Admin | Create category (name) |
| PUT /categories/:id | Admin | Update category name |
| DELETE /categories/:id | Admin | Delete unused category |
| GET /products | Public | search, category, max, stock, sort, page |
| GET /products/:id | Public | Active product detail |
| GET /products/admin | Admin | All products |
| POST /products | Admin | Add product |
| PUT /products/:id | Admin | Edit product |
| DELETE /products/:id | Admin | Remove product |
| GET /cart | Customer | Read persistent cart |
| POST /cart | Customer | productId, variant, quantity |
| PATCH /cart/:id | Customer | Set quantity (cart item id) |
| DELETE /cart/:id | Customer | Remove item |
| GET /wishlist | Customer | List saved products |
| PUT /wishlist/:id | Customer | Save product |
| DELETE /wishlist/:id | Customer | Remove saved product |
| POST /orders | Customer | addressId, payment: mock-success/mock-failed, paymentMethod: UPI/Card/Wallet/Net Banking |
| GET /orders/mine | Customer | Own order history |
| GET /orders/:id | Owner/Admin | Order detail and status history |
| GET /admin/orders | Admin | All orders |
| PATCH /admin/orders/:id | Admin | status update |
| GET /admin/stats | Admin | Aggregation dashboard |

## 6. Testing, limitations and security
- Syntax checked server JavaScript with Node, client JSX with TypeScript parser, CSS with PostCSS, and route references; full npm install/build/database workflow not executed in generation environment (dependencies not installed). Run locally before submitting.
- The included Postman collection is a starting point. Set variables token/productId/addressId/orderId via responses; use separate admin/customer tokens.
- Access token expires in 15 minutes, stays in JS memory. Opaque refresh token is kept in an HttpOnly SameSite=Strict cookie, hashed in DB, expires in seven days. Logout increments sessionVersion and invalidates access tokens. One active session per account. Secure cookies in production. No email reset flow (no mail service supplied). Demo sign-in shortcuts are intended for local demo only.
- Checkout and stock writes use conditional stock updates, single-process serialization and compensating rollback; not crash-atomic across collections. Production should use MongoDB replica-set transactions, idempotency keys, rate limits, rotated refresh sessions and stronger monitoring. Socket notifications send only an order ID; REST enforces access. Production should also revoke existing sockets on logout/expiry. External HTTPS images may require internet; the provided SVGs are local.
- Keep `.env` out of Git and never publish live credentials. The storefront uses mock payments only; explain and customize the code before submitting.