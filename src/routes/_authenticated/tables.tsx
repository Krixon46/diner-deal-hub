import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, ShoppingBag, Trash2, Users, ArrowRight } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import {
  meQueryOptions,
  ordersQueryOptions,
  tablesQueryOptions,
  type TableStatus,
} from "@/lib/api";
import { currency } from "@/lib/format";

const STATUSES: TableStatus[] = ["available", "occupied", "reserved", "cleaning"];

export const Route = createFileRoute("/_authenticated/tables")({
  head: () => ({
    meta: [
      { title: "Tables | Saffron POS" },
      {
        name: "description",
        content: "Track restaurant table numbers, seating capacity and live floor status.",
      },
      { property: "og:title", content: "Tables | Saffron POS" },
      {
        property: "og:description",
        content: "Live floor plan status for every table in the restaurant.",
      },
    ],
  }),
  component: TablesPage,
});

function TablesPage() {
  const queryClient = useQueryClient();
  const { data: me } = useQuery(meQueryOptions());
  const tables = useQuery(tablesQueryOptions());
  const orders = useQuery(ordersQueryOptions());

  const [open, setOpen] = useState(false);
  const [tableNumber, setTableNumber] = useState("");
  const [capacity, setCapacity] = useState("2");

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["restaurant_tables"] });

  const createTable = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("restaurant_tables")
        .insert({ table_number: tableNumber.trim(), capacity: Number(capacity) });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Table added");
      setOpen(false);
      setTableNumber("");
      setCapacity("2");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: TableStatus }) => {
      const { error } = await supabase.from("restaurant_tables").update({ status }).eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  const removeTable = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("restaurant_tables").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Table removed");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  // Map active orders to their table_id
  const activeOrdersByTable = (orders.data ?? [])
    .filter((order) => order.table_id && !["served", "cancelled"].includes(order.status))
    .reduce(
      (acc, order) => {
        if (order.table_id) acc[order.table_id] = order;
        return acc;
      },
      {} as Record<string, (typeof orders.data)[number]>,
    );

  return (
    <>
      <PageHeader
        title="Tables Floor Plan"
        description="Live status, capacity, and active order tracking for all restaurant tables."
        actions={
          me?.isManager ? (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button className="bg-primary text-primary-foreground shadow">
                  <Plus className="mr-1.5 h-4 w-4" /> Add table
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Add a table</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="table-number">Table number</Label>
                    <Input
                      id="table-number"
                      value={tableNumber}
                      onChange={(e) => setTableNumber(e.target.value)}
                      placeholder="T13"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="capacity">Seats</Label>
                    <Input
                      id="capacity"
                      type="number"
                      min={1}
                      value={capacity}
                      onChange={(e) => setCapacity(e.target.value)}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button
                    onClick={() => createTable.mutate()}
                    disabled={!tableNumber.trim() || createTable.isPending}
                  >
                    Save table
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          ) : null
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {(tables.data ?? []).map((table) => {
          const activeOrder = activeOrdersByTable[table.id];
          return (
            <div
              key={table.id}
              className={`rounded-xl border p-5 shadow-sm transition-all ${
                table.status === "occupied"
                  ? "border-primary/40 bg-card ring-1 ring-primary/20"
                  : "border-border bg-card hover:shadow-md"
              }`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-xl font-bold text-card-foreground">
                    {table.table_number}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Users className="h-3.5 w-3.5" /> {table.capacity} seats
                  </p>
                </div>
                <StatusBadge value={table.status} />
              </div>

              {/* Active Order Summary Block */}
              {activeOrder ? (
                <div className="mt-3.5 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs">
                  <div className="flex items-center justify-between font-mono font-semibold text-foreground">
                    <span>{activeOrder.order_number}</span>
                    <span className="text-primary">{currency(activeOrder.total)}</span>
                  </div>
                  <p className="mt-1 text-muted-foreground truncate">
                    {activeOrder.order_items?.length ?? 0} item(s) ·{" "}
                    {activeOrder.customer_name ?? "Guest"}
                  </p>
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    className="mt-2 w-full text-xs h-7 border-primary/30 text-primary hover:bg-primary/10"
                  >
                    <Link to="/orders">
                      View / Checkout <ArrowRight className="ml-1 h-3 w-3" />
                    </Link>
                  </Button>
                </div>
              ) : table.status === "available" ? (
                <div className="mt-3.5">
                  <Button asChild size="sm" variant="secondary" className="w-full text-xs h-8">
                    <Link to={`/orders?table_id=${table.id}`}>
                      <ShoppingBag className="mr-1.5 h-3.5 w-3.5" /> Start Order
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="mt-3.5 h-[68px] flex items-center justify-center text-xs text-muted-foreground">
                  No active dining order
                </div>
              )}

              <div className="mt-4 flex items-center gap-2 border-t border-border pt-3">
                <Select
                  value={table.status}
                  onValueChange={(status) =>
                    setStatus.mutate({ id: table.id, status: status as TableStatus })
                  }
                >
                  <SelectTrigger className="flex-1 h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUSES.map((status) => (
                      <SelectItem key={status} value={status}>
                        {status.charAt(0).toUpperCase() + status.slice(1)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {me?.isManager ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label={`Remove table ${table.table_number}`}
                    onClick={() => removeTable.mutate(table.id)}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {tables.data?.length === 0 ? (
        <p className="text-sm text-muted-foreground">No tables found.</p>
      ) : null}
    </>
  );
}
