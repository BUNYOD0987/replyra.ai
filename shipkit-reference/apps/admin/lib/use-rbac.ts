"use client";

import { useSession } from "./auth";
import { useEffect, useState } from "react";
import { api } from "./eden";

interface UserWithRoles {
  id: string;
  roles: string[];
  permissions: string[];
}

export function useRBAC() {
  const { data: session, isPending } = useSession();
  const [userRoles, setUserRoles] = useState<UserWithRoles | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchUserRoles() {
      if (!session?.user?.id) {
        setLoading(false);
        return;
      }

      try {
        const { data, error } = await api.api.v1.admin.dashboard.get();

        if (!error && data) {
          setUserRoles(data.user);
        }
      } catch (error) {
        console.error("Failed to fetch user roles:", error);
      } finally {
        setLoading(false);
      }
    }

    fetchUserRoles();
  }, [session?.user?.id]);

  const hasRole = (role: string) => {
    return userRoles?.roles.includes(role) ?? false;
  };

  const hasAnyRole = (roles: string[]) => {
    return roles.some((role) => hasRole(role));
  };

  const hasPermission = (permission: string) => {
    return userRoles?.permissions.includes(permission) ?? false;
  };

  const hasAnyPermission = (permissions: string[]) => {
    return permissions.some((permission) => hasPermission(permission));
  };

  return {
    session,
    userRoles,
    loading: isPending || loading,
    hasRole,
    hasAnyRole,
    hasPermission,
    hasAnyPermission,
  };
}
