"use client";

import { useEffect } from "react";
import { Users, BarChart3, Settings, Phone } from "lucide-react";
import { useRBAC } from "@/lib/use-rbac";
import { usePageHeader } from "@/lib/page-header-context";

export default function DashboardPage() {
  const { session, userRoles, loading } = useRBAC();
  const { setPageHeader } = usePageHeader();

  useEffect(() => {
    setPageHeader("Dashboard");
  }, [setPageHeader]);

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <div className="text-muted-foreground">Loading...</div>
      </div>
    );
  }

  return (
    <div className="flex-1 p-6">
        {/* Welcome Section */}
        <div className="mb-8">
          <h1 className="text-display text-4xl font-light text-foreground mb-2">
            Welcome back
          </h1>
          <p className="text-muted-foreground">
            {session?.user?.name || session?.user?.email}
            {userRoles && (
              <span className="ml-2 text-xs">
                ({userRoles.roles.join(", ")})
              </span>
            )}
          </p>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            {
              title: "Total Users",
              value: "1,234",
              icon: Users,
              change: "+12%",
              positive: true,
            },
            {
              title: "Active Calls",
              value: "456",
              icon: Phone,
              change: "+5%",
              positive: true,
            },
            {
              title: "Total Calls",
              value: "12.5K",
              icon: BarChart3,
              change: "-2%",
              positive: false,
            },
            {
              title: "System Status",
              value: "Healthy",
              icon: Settings,
              change: "100%",
              positive: true,
            },
          ].map((stat, index) => {
            const Icon = stat.icon
            return (
              <div
                key={index}
                className="border border-border bg-card p-6"
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-[11px] tracking-wide-plus uppercase text-muted-foreground mb-2">
                      {stat.title}
                    </p>
                    <p className="text-display text-3xl font-light text-foreground mb-2">
                      {stat.value}
                    </p>
                    <p
                      className={`text-xs ${
                        stat.positive ? "text-green-500" : "text-red-500"
                      }`}
                    >
                      {stat.change} from last month
                    </p>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center border border-border">
                    <Icon className="h-5 w-5 text-muted-foreground" />
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Quick Actions & Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="border border-border bg-card p-6">
            <h3 className="text-[11px] tracking-wide-plus uppercase text-muted-foreground mb-4">
              Quick Actions
            </h3>
            <div className="space-y-2">
              {[
                "Create New User",
                "View Reports",
                "System Settings",
                "Export Data",
              ].map((action, index) => (
                <button
                  key={index}
                  className="w-full border border-border bg-background px-4 py-3 text-left text-sm text-foreground hover:bg-muted transition-colors"
                >
                  {action}
                </button>
              ))}
            </div>
          </div>

          <div className="border border-border bg-card p-6">
            <h3 className="text-[11px] tracking-wide-plus uppercase text-muted-foreground mb-4">
              Recent Activity
            </h3>
            <div className="space-y-4">
              {[
                { action: "User login", time: "2 minutes ago" },
                { action: "Report generated", time: "15 minutes ago" },
                { action: "Settings updated", time: "1 hour ago" },
                { action: "Data exported", time: "2 hours ago" },
              ].map((activity, index) => (
                <div
                  key={index}
                  className="flex items-center justify-between border-b border-border pb-3 last:border-0 last:pb-0"
                >
                  <span className="text-sm text-foreground">
                    {activity.action}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {activity.time}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
  )
}
