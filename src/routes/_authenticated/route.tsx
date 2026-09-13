import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { AppShell } from "@/components/app-shell";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    // Check Supabase session — this is the ONLY source of truth
    const { data } = await supabase.auth.getUser();
    if (data?.user) return { user: data.user };

    // No valid Supabase session → clear any stale localStorage cache and redirect
    if (typeof window !== "undefined") {
      localStorage.removeItem("saffron_pos_local_user");
    }
    throw redirect({ to: "/auth" });
  },
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});
