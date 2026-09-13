# Restaurant Management System — Phase 1

A staff-facing web app for running daily restaurant operations: sign-in with roles, a dashboard of live numbers, menu, tables, and orders.

## What Phase 1 delivers

1. **Backend setup** — database, logins, and image storage enabled for the project.
2. **Sign in / sign up** with four roles: admin, manager, cashier, staff. New accounts get the `staff` role by default; an admin can promote others.
3. **App shell** — sidebar navigation (Dashboard, Menu, Tables, Orders, Staff), top bar with the signed-in user and sign-out, collapsing to a drawer on tablet/mobile.
4. **Dashboard** — cards for today's revenue, today's order count, active (occupied) tables, and low-stock items; plus a recent-orders list.
5. **Menu management** — categories and items (name, price, description, image upload, availability toggle), searchable table with create/edit/delete.
6. **Table management** — table number, capacity, status (available, occupied, reserved, cleaning), shown as a status grid.
7. **Order management** — create dine-in / takeaway / delivery orders by picking menu items, auto-computed totals, and status flow: pending → confirmed → preparing → ready → served, with cancel.

Not in Phase 1 (later, on request): payments/checkout receipts, inventory purchasing, reservations, kitchen display screen, reports and charts, shift management.

## Design

Restaurant POS look: dark slate sidebar, light content area, warm amber accent for primary actions, one green/amber/red/grey status colour set reused across orders and tables. Clear data tables, generous touch targets for tablet use, readable numeric typography on dashboard cards. All colours come from a single semantic token set so the whole app can be re-themed at once.

## Database schema

```text
profiles(id -> auth user, full_name, phone, created_at)
user_roles(id, user_id, role)            -- roles kept in their own table
menu_categories(id, name, sort_order, is_active)
menu_items(id, category_id, name, description, price, image_url,
           is_available, stock_qty, low_stock_threshold)
restaurant_tables(id, table_number unique, capacity, status)
orders(id, order_number, order_type, status, table_id?, customer_name?,
       customer_phone?, subtotal, tax, total, created_by, created_at)
order_items(id, order_id, menu_item_id, item_name, unit_price, quantity, line_total, notes)
payments(id, order_id, method, amount, status, paid_at)
```

Relationships: order_items → orders (cascade) and → menu_items; orders → restaurant_tables; payments → orders. Constraints: positive prices/quantities, enum-checked order type, order status, table status, payment method, unique table numbers and order numbers.

Security: row-level security on every table. Signed-in staff can read menu, tables, and orders. Menu and table edits require manager or admin. Orders and order items can be created and advanced by any signed-in staff member; cancelling and deleting require manager or admin. Roles are readable by the owner and manageable only by admins, checked through a privileged helper function so policies can't be bypassed.

## Technical notes

- TanStack Start routes: public `/` sign-in landing and `/auth`; everything else under an authenticated layout (`/dashboard`, `/menu`, `/tables`, `/orders`).
- Data access through server functions with the authenticated Supabase client, wrapped in TanStack Query hooks; no direct privileged access from the browser.
- Roles live in a separate `user_roles` table with a `has_role()` security-definer function — never on the profile row — to prevent privilege escalation.
- Menu images stored in a public storage bucket; upload restricted to manager/admin.
- Reusable pieces: `DataTable`, `StatCard`, `StatusBadge`, `PageHeader`, form dialogs — kept in `src/components/`.
- Each page gets its own title and description metadata.
- Standard Vite/TypeScript project, so it syncs to GitHub and runs locally in VS Code with `npm install` and `npm run dev`.

## Verification before hand-off

Sign up, sign in, land on the dashboard, create a category and item with an image, add a table, create a dine-in order, move it through every status, and confirm the dashboard numbers change — checked at desktop and mobile widths.
