import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { meQueryOptions, staffQueryOptions, type AppRole } from "@/lib/api";
import { dateTime } from "@/lib/format";

const ROLES: AppRole[] = ["admin", "manager", "cashier", "staff"];

export const Route = createFileRoute("/_authenticated/staff")({
  head: () => ({
    meta: [
      { title: "Staff & Roles | Saffron POS" },
      {
        name: "description",
        content:
          "Review restaurant staff accounts and assign admin, manager, cashier or staff roles.",
      },
      { property: "og:title", content: "Staff & Roles | Saffron POS" },
      {
        property: "og:description",
        content: "Role-based access control for the restaurant team.",
      },
    ],
  }),
  component: StaffPage,
});

function StaffPage() {
  const queryClient = useQueryClient();
  const { data: me } = useQuery(meQueryOptions());
  const staff = useQuery(staffQueryOptions());

  const setRole = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: AppRole }) => {
      const del = await supabase.from("user_roles").delete().eq("user_id", userId);
      if (del.error) throw new Error(del.error.message);
      const ins = await supabase.from("user_roles").insert({ user_id: userId, role });
      if (ins.error) throw new Error(ins.error.message);
    },
    onSuccess: () => {
      toast.success("Role updated");
      queryClient.invalidateQueries({ queryKey: ["staff"] });
      queryClient.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (me && !me.isManager) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center">
        <div className="rounded-full bg-destructive/10 p-4 text-destructive mb-3">
          <ShieldAlert className="h-8 w-8" />
        </div>
        <h2 className="text-lg font-bold text-foreground">Access Denied</h2>
        <p className="mt-1 text-sm text-muted-foreground max-w-sm">
          Staff management is restricted to Restaurant Managers and Admins only.
        </p>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Staff & roles"
        description={
          me?.isAdmin
            ? "Assign what each teammate can do."
            : "Your team. Only admins can change roles."
        }
      />

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-muted/60 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">Name</th>
                <th className="px-5 py-3 text-left font-semibold">Phone</th>
                <th className="px-5 py-3 text-left font-semibold">Joined</th>
                <th className="px-5 py-3 text-left font-semibold">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(staff.data ?? []).map((person) => (
                <tr key={person.id}>
                  <td className="px-5 py-3 font-medium text-card-foreground">
                    {person.full_name || "—"}
                  </td>
                  <td className="px-5 py-3 text-muted-foreground">{person.phone ?? "—"}</td>
                  <td className="px-5 py-3 text-muted-foreground">{dateTime(person.created_at)}</td>
                  <td className="px-5 py-3">
                    {me?.isAdmin ? (
                      <Select
                        value={person.roles[0] ?? "staff"}
                        onValueChange={(role) =>
                          setRole.mutate({ userId: person.id, role: role as AppRole })
                        }
                      >
                        <SelectTrigger className="w-40">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ROLES.map((role) => (
                            <SelectItem key={role} value={role}>
                              {role.charAt(0).toUpperCase() + role.slice(1)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <div className="flex gap-1">
                        {person.roles.map((role) => (
                          <StatusBadge key={role} value={role} />
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {staff.data?.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-10 text-center text-muted-foreground">
                    Only your own account is visible with your current role.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
