import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { UtensilsCrossed, Shield, User } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Staff Sign In | Saffron POS Restaurant Manager" },
      {
        name: "description",
        content:
          "Sign in to Saffron POS to manage restaurant orders, menu, tables and staff in one place.",
      },
      { property: "og:title", content: "Staff Sign In | Saffron POS" },
      {
        property: "og:description",
        content: "Secure staff access to the Saffron POS restaurant management system.",
      },
    ],
  }),
  component: AuthPage,
});

export function AuthPage() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("admin@saffron.pos");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [selectedRole, setSelectedRole] = useState<"admin" | "staff">("admin");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Check if user already has a valid Supabase session
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        window.location.href = "/dashboard";
      }
    });
  }, []);

  /** Sync roles to user_roles table after sign-in/sign-up */
  async function syncRoles(userId: string, isAdmin: boolean) {
    try {
      if (isAdmin) {
        await supabase
          .from("user_roles")
          .upsert({ user_id: userId, role: "admin" }, { onConflict: "user_id,role" });
        await supabase
          .from("user_roles")
          .upsert({ user_id: userId, role: "manager" }, { onConflict: "user_id,role" });
        await supabase
          .from("user_roles")
          .upsert({ user_id: userId, role: "staff" }, { onConflict: "user_id,role" });
      } else {
        await supabase
          .from("user_roles")
          .upsert({ user_id: userId, role: "staff" }, { onConflict: "user_id,role" });
      }
    } catch {
      // Non-critical — roles may already exist from the trigger
    }
  }

  function isAdminEmail(emailStr: string): boolean {
    return (
      emailStr.includes("admin") ||
      emailStr.includes("manager") ||
      emailStr === "admin@saffron.pos"
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    const cleanEmail = email.trim().toLowerCase();

    try {
      if (mode === "signup") {
        // ─── REGISTRATION ───
        const isAdmin = selectedRole === "admin" || isAdminEmail(cleanEmail);
        const displayName =
          fullName.trim() || (isAdmin ? "Manager Admin" : "Staff Member");

        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: displayName,
              role: isAdmin ? "admin" : "staff",
            },
          },
        });

        if (signUpError) {
          throw signUpError;
        }

        // If email confirmation is disabled, the user is auto-confirmed and we get a session
        if (signUpData?.session) {
          // User is auto-confirmed — sync roles and redirect
          if (signUpData.user) {
            await syncRoles(signUpData.user.id, isAdmin);
          }
          // Cache role info for UI
          cacheUserLocally(signUpData.user!, isAdmin, displayName);
          toast.success(`Account created! Signed in as ${isAdmin ? "Admin" : "Staff"}.`);
          setTimeout(() => {
            window.location.href = "/dashboard";
          }, 200);
        } else {
          // Email confirmation is enabled — user cannot sign in!
          // We must warn them since these are fake emails.
          toast.error(
            "Registration failed: Email Confirmations are enabled in your Supabase Dashboard! Please disable them (Authentication -> Providers -> Email) to use fake emails like admin@saffron.pos.",
            { duration: 10000 }
          );
        }
      } else {
        // ─── SIGN IN ───
        const { data: signInData, error: signInError } =
          await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password,
          });

        if (signInError) {
          throw signInError;
        }

        if (!signInData?.user) {
          throw new Error("Sign-in failed — no user returned.");
        }

        const isAdmin = isAdminEmail(cleanEmail);
        const displayName =
          signInData.user.user_metadata?.full_name ||
          (isAdmin ? "Manager Admin" : "Staff Member");

        // Sync roles to DB (in case trigger didn't fire or roles are missing)
        await syncRoles(signInData.user.id, isAdmin);

        // Cache role info for fast UI rendering
        cacheUserLocally(signInData.user, isAdmin, displayName);

        toast.success(`Signed in as ${isAdmin ? "Admin" : "Staff"}!`);
        setTimeout(() => {
          window.location.href = "/dashboard";
        }, 200);
      }
    } catch (error: any) {
      let message = error instanceof Error ? error.message : "Authentication failed";
      
      // Friendly error mapping for common Supabase auth issues
      if (message.includes("Password is known to be weak")) {
        message = "Please choose a stronger password (e.g. use a mix of letters, numbers, and avoid common words).";
      } else if (message.includes("Invalid login credentials")) {
        message = "Invalid email or password. If you haven't created an account yet, please use the 'Create account' tab first.";
      }
      
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  /** Store role info in localStorage for fast UI access (cache only — Supabase session is the source of truth) */
  function cacheUserLocally(
    user: { id: string; email?: string },
    isAdmin: boolean,
    displayName: string,
  ) {
    const roles = isAdmin ? ["admin", "manager", "staff"] : ["staff"];
    localStorage.setItem(
      "saffron_pos_local_user",
      JSON.stringify({
        id: user.id,
        email: user.email,
        fullName: displayName,
        roles,
        isManager: isAdmin,
        isAdmin,
      }),
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-sidebar px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl sm:p-8">
        <div className="flex items-center gap-3 mb-6">
          <span className="rounded-lg bg-primary p-2.5 text-primary-foreground shadow">
            <UtensilsCrossed className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-card-foreground">Saffron POS</h1>
            <p className="text-xs text-muted-foreground">Restaurant Management System</p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Authentication mode"
          className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 mb-6"
        >
          {(["signin", "signup"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => setMode(value)}
              className={
                mode === value
                  ? "rounded-md bg-card px-3 py-1.5 text-sm font-semibold text-card-foreground shadow-sm transition-all"
                  : "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-all"
              }
            >
              {value === "signin" ? "Sign in" : "Create account"}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="fullName">Full name</Label>
                <Input
                  id="fullName"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Priya Sharma"
                  required
                />
              </div>

              {/* Role Selection on Register */}
              <div className="space-y-1.5">
                <Label>Account Role</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedRole("admin")}
                    className={`flex items-center justify-center gap-2 rounded-lg border p-2.5 text-xs font-semibold transition-all ${
                      selectedRole === "admin"
                        ? "border-primary bg-primary/10 text-primary ring-1 ring-primary"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/50"
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5" />
                    Manager / Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedRole("staff")}
                    className={`flex items-center justify-center gap-2 rounded-lg border p-2.5 text-xs font-semibold transition-all ${
                      selectedRole === "staff"
                        ? "border-primary bg-primary/10 text-primary ring-1 ring-primary"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/50"
                    }`}
                  >
                    <User className="h-3.5 w-3.5" />
                    Staff Member
                  </button>
                </div>
              </div>
            </>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="email">Work email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@saffron.pos or staff@saffron.pos"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              required
            />
            {mode === "signup" && (
              <p className="text-[10px] text-muted-foreground mt-1">
                Use a strong password (at least 6 characters, avoiding common words).
              </p>
            )}
          </div>

          <Button
            type="submit"
            className="w-full bg-primary text-primary-foreground font-semibold py-2"
            disabled={busy}
          >
            {busy ? "Processing…" : mode === "signin" ? "Sign in" : "Create account"}
          </Button>
        </form>

        <p className="mt-6 text-xs text-center text-muted-foreground">
          Use <strong className="text-foreground">admin@saffron.pos</strong> for Manager role or{" "}
          <strong className="text-foreground">staff@saffron.pos</strong> for Staff role.
        </p>
      </div>
    </div>
  );
}
