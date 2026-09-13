import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  IndianRupee,
  ReceiptText,
  Utensils,
  TrendingUp,
  PieChart as PieChartIcon,
  ShoppingBag,
  Plus,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
} from "recharts";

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

const STATUS_COLORS: Record<string, string> = {
  pending: "hsl(var(--warning))",
  confirmed: "hsl(217, 91%, 60%)",
  preparing: "hsl(38, 92%, 50%)",
  ready: "hsl(142, 71%, 45%)",
  served: "hsl(160, 84%, 39%)",
  cancelled: "hsl(var(--destructive))",
};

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

  // 1. Hourly Revenue aggregation
  const hourlyMap: Record<number, number> = {};
  for (let h = 9; h <= 22; h++) {
    hourlyMap[h] = 0;
  }

  (orders.data ?? []).forEach((order) => {
    if (order.status === "cancelled") return;
    const date = new Date(order.created_at);
    const hour = date.getHours();
    if (hour >= 9 && hour <= 22) {
      hourlyMap[hour] = (hourlyMap[hour] || 0) + Number(order.total);
    }
  });

  const hourlyRevenueData = Object.keys(hourlyMap).map((h) => {
    const hourNum = parseInt(h, 10);
    const formattedHour =
      hourNum === 12 ? "12 PM" : hourNum > 12 ? `${hourNum - 12} PM` : `${hourNum} AM`;
    return {
      hour: formattedHour,
      revenue: Math.round(hourlyMap[hourNum]),
    };
  });

  // 2. Top Selling Dishes aggregation
  const itemSalesMap: Record<string, { name: string; qty: number; total: number }> = {};
  (orders.data ?? []).forEach((order) => {
    if (order.status === "cancelled") return;
    (order.order_items ?? []).forEach((item) => {
      if (!itemSalesMap[item.item_name]) {
        itemSalesMap[item.item_name] = { name: item.item_name, qty: 0, total: 0 };
      }
      itemSalesMap[item.item_name].qty += item.quantity;
      itemSalesMap[item.item_name].total += Number(item.line_total);
    });
  });

  const topSellingData = Object.values(itemSalesMap)
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);

  // 3. Order Status Distribution
  const statusCounts: Record<string, number> = {};
  (orders.data ?? []).forEach((order) => {
    statusCounts[order.status] = (statusCounts[order.status] || 0) + 1;
  });

  const statusDistributionData = Object.entries(statusCounts).map(([status, count]) => ({
    name: status.charAt(0).toUpperCase() + status.slice(1),
    value: count,
    statusKey: status,
  }));

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="A live view of today's restaurant performance."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" asChild>
              <Link to="/tables">
                <Utensils className="mr-2 h-4 w-4" />
                View Tables
              </Link>
            </Button>
            <Button asChild className="bg-primary text-primary-foreground shadow">
              <Link to="/orders">
                <Plus className="mr-2 h-4 w-4" />
                New Order
              </Link>
            </Button>
          </div>
        }
      />

      {/* Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Revenue today"
          value={currency(revenue)}
          hint={`${todaysOrders.length} orders placed today`}
          icon={IndianRupee}
          accent="success"
        />
        <StatCard
          label="Orders today"
          value={todaysOrders.length}
          hint={`${todaysOrders.filter((o) => !["served", "cancelled"].includes(o.status)).length} currently active`}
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

      {/* Analytics Charts Row */}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {/* Hourly Revenue Trend Chart */}
        <section className="rounded-xl border border-border bg-card p-5 shadow-sm lg:col-span-2">
          <header className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="flex items-center text-sm font-semibold text-card-foreground">
                <TrendingUp className="mr-2 h-4 w-4 text-primary" />
                Hourly Revenue Trend
              </h2>
              <p className="text-xs text-muted-foreground">
                Revenue distribution across service hours
              </p>
            </div>
            <span className="rounded-md bg-accent px-2.5 py-1 font-mono text-xs text-accent-foreground font-medium">
              Peak Hours
            </span>
          </header>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={hourlyRevenueData}
                margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="hour"
                  stroke="#888888"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#888888"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `₹${v}`}
                />
                <Tooltip
                  formatter={(value: number) => [`₹${value.toLocaleString("en-IN")}`, "Revenue"]}
                  contentStyle={{
                    backgroundColor: "#1e293b",
                    borderRadius: "8px",
                    borderColor: "#334155",
                    color: "#fff",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#revenueGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Order Status Distribution */}
        <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <header className="mb-4">
            <h2 className="flex items-center text-sm font-semibold text-card-foreground">
              <PieChartIcon className="mr-2 h-4 w-4 text-primary" />
              Order Status Breakdown
            </h2>
            <p className="text-xs text-muted-foreground">
              Overview of all orders by current status
            </p>
          </header>
          <div className="flex h-64 flex-col items-center justify-center">
            {statusDistributionData.length === 0 ? (
              <p className="text-sm text-muted-foreground">No order status data</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusDistributionData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {statusDistributionData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={STATUS_COLORS[entry.statusKey] || "hsl(var(--primary))"}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#1e293b",
                      borderRadius: "8px",
                      borderColor: "#334155",
                      color: "#fff",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="mt-2 flex flex-wrap justify-center gap-3 text-xs">
            {statusDistributionData.map((item) => (
              <div key={item.name} className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{
                    backgroundColor: STATUS_COLORS[item.statusKey] || "hsl(var(--primary))",
                  }}
                />
                <span className="text-muted-foreground">
                  {item.name} ({item.value})
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Top Dishes Bar Chart & Recent Orders Row */}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {/* Top Selling Items */}
        <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <header className="mb-4">
            <h2 className="flex items-center text-sm font-semibold text-card-foreground">
              <ShoppingBag className="mr-2 h-4 w-4 text-primary" />
              Top Selling Dishes
            </h2>
            <p className="text-xs text-muted-foreground">Most popular items by quantity sold</p>
          </header>
          <div className="h-64 w-full">
            {topSellingData.length === 0 ? (
              <p className="px-5 py-8 text-sm text-muted-foreground">No item sales recorded yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topSellingData}
                  layout="vertical"
                  margin={{ top: 5, right: 10, left: 20, bottom: 5 }}
                >
                  <XAxis
                    type="number"
                    stroke="#888888"
                    fontSize={11}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    stroke="#888888"
                    fontSize={11}
                    width={90}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: number) => [`${value} items sold`, "Quantity"]}
                    contentStyle={{
                      backgroundColor: "#1e293b",
                      borderRadius: "8px",
                      borderColor: "#334155",
                      color: "#fff",
                    }}
                  />
                  <Bar dataKey="qty" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* Recent Orders List */}
        <section className="rounded-xl border border-border bg-card shadow-sm lg:col-span-2">
          <header className="flex items-center justify-between border-b border-border px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-card-foreground">Recent Orders</h2>
              <p className="text-xs text-muted-foreground">Live incoming order feed</p>
            </div>
            <Link to="/orders" className="text-xs font-medium text-primary hover:underline">
              View all orders →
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
                  className="flex flex-wrap items-center gap-3 px-5 py-3.5 text-sm hover:bg-muted/40 transition-colors"
                >
                  <span className="font-mono font-semibold text-card-foreground">
                    {order.order_number}
                  </span>
                  <StatusBadge value={order.order_type} />
                  <StatusBadge value={order.status} />
                  <span className="text-xs text-muted-foreground">
                    {order.restaurant_tables?.table_number
                      ? `Table ${order.restaurant_tables.table_number}`
                      : (order.customer_name ?? "Walk-in")}
                  </span>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {dateTime(order.created_at)}
                  </span>
                  <span className="w-24 text-right font-mono font-bold text-card-foreground tabular-nums">
                    {currency(order.total)}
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
