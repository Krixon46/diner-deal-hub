import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, IndianRupee, ReceiptText, Utensils } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { menuItemsQueryOptions, ordersQueryOptions, tablesQueryOptions } from "@/lib/api";
import { currency, dateTime } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard | Saffron POS" },
      {
        name: "description",
        content: "Today's revenue, order volume, occupied tables and low-stock menu items.",
      },
      { property: "og:title", content: "Dashboard | Saffron POS" },
      {
        property: "og:description",
        content: "Live restaurant metrics for revenue, orders, tables and stock.",
      },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const orders = useQuery(ordersQueryOptions());
  const tables = useQuery(tablesQueryOptions());
  const items = useQuery(menuItemsQueryOptions());

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const todaysOrders = (orders.data ?? []).filter(
    (order) => new Date(order.created_at) >= startOfToday,
  );
  const revenue = todaysOrders
    .filter((order) => order.status !== "cancelled")
    .reduce((sum, order) => sum + Number(order.total), 0);
  const occupied = (tables.data ?? []).filter((t) => t.status === "occupied").length;
  const lowStock = (items.data ?? []).filter((i) => i.stock_qty <= i.low_stock_threshold);
  const recent = (orders.data ?? []).slice(0, 8);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="A live view of today's service."
        actions={
          <Button asChild>
            <Link to="/orders">New order</Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Revenue today"
          value={currency(revenue)}
          hint={`${todaysOrders.length} orders placed`}
          icon={IndianRupee}
          accent="success"
        />
        <StatCard
          label="Orders today"
          value={todaysOrders.length}
          hint={`${todaysOrders.filter((o) => !["served", "cancelled"].includes(o.status)).length} still open`}
          icon={ReceiptText}
          accent="info"
        />
        <StatCard
          label="Active tables"
          value={`${occupied} / ${tables.data?.length ?? 0}`}
          hint="Tables currently occupied"
          icon={Utensils}
          accent="primary"
        />
        <StatCard
          label="Low stock items"
          value={lowStock.length}
          hint={lowStock.length ? lowStock.map((i) => i.name).join(", ") : "All items stocked"}
          icon={AlertTriangle}
          accent="warning"
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <section className="rounded-xl border border-border bg-card lg:col-span-2">
          <header className="flex items-center justify-between border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold text-card-foreground">Recent orders</h2>
            <Link to="/orders" className="text-xs font-medium text-primary hover:underline">
              View all
            </Link>
          </header>
          <div className="divide-y divide-border">
            {recent.length === 0 ? (
              <p className="px-5 py-8 text-sm text-muted-foreground">
                No orders yet. Create the first one from the Orders page.
              </p>
            ) : (
              recent.map((order) => (
                <div
                  key={order.id}
                  className="flex flex-wrap items-center gap-3 px-5 py-3.5 text-sm"
                >
                  <span className="font-mono font-medium text-card-foreground">
                    {order.order_number}
                  </span>
                  <StatusBadge value={order.order_type} />
                  <StatusBadge value={order.status} />
                  <span className="text-muted-foreground">
                    {order.restaurant_tables?.table_number ?? order.customer_name ?? "—"}
                  </span>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {dateTime(order.created_at)}
                  </span>
                  <span className="w-20 text-right font-mono font-semibold text-card-foreground tabular-nums">
                    {currency(order.total)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card">
          <header className="border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold text-card-foreground">Needs restocking</h2>
          </header>
          <div className="divide-y divide-border">
            {lowStock.length === 0 ? (
              <p className="px-5 py-8 text-sm text-muted-foreground">
                Every dish is above its low-stock level.
              </p>
            ) : (
              lowStock.map((item) => (
                <div key={item.id} className="flex items-center gap-3 px-5 py-3.5 text-sm">
                  <span className="truncate text-card-foreground">{item.name}</span>
                  <span className="ml-auto font-mono text-warning tabular-nums">
                    {item.stock_qty} left
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </>
  );
}
