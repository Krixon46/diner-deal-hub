import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Users } from "lucide-react";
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
import { meQueryOptions, tablesQueryOptions, type TableStatus } from "@/lib/api";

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

  return (
    <>
      <PageHeader
        title="Tables"
        description="Seating capacity and live status for the floor."
        actions={
          me?.isManager ? (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button>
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
        {(tables.data ?? []).map((table) => (
          <div key={table.id} className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-mono text-xl font-semibold text-card-foreground">
                  {table.table_number}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Users className="h-3.5 w-3.5" /> {table.capacity} seats
                </p>
              </div>
              <StatusBadge value={table.status} />
            </div>

            <div className="mt-4 flex items-center gap-2">
              <Select
                value={table.status}
                onValueChange={(status) =>
                  setStatus.mutate({ id: table.id, status: status as TableStatus })
                }
              >
                <SelectTrigger className="flex-1">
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
                  aria-label={`Remove table ${table.table_number}`}
                  onClick={() => removeTable.mutate(table.id)}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      {tables.data?.length === 0 ? (
        <p className="text-sm text-muted-foreground">No tables yet.</p>
      ) : null}
    </>
  );
}
