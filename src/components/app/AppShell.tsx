"use client";

import { useState } from "react";
import Sidebar from "./Sidebar";
import AppTopbar from "./AppTopbar";

export default function AppShell({
  userName,
  userEmail,
  children,
}: {
  userName: string;
  userEmail: string;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen">
      <Sidebar mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
      <div className="lg:pl-64">
        <AppTopbar
          userName={userName}
          userEmail={userEmail}
          onMenu={() => setMobileOpen(true)}
        />
        <main className="px-4 py-8 lg:px-8 lg:py-10 max-w-[1600px] mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
