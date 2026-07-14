"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/eden";
import { useRBAC } from "@/lib/use-rbac";
import { Users, Shield, Trash2 } from "lucide-react";

interface User {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
}

interface Role {
  id: string;
  name: string;
  description: string | null;
}

export function UsersTable() {
  const { hasPermission } = useRBAC();
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        // Type-safe API calls с Eden Treaty
        const [usersResponse, rolesResponse] = await Promise.all([
          api.api.v1.admin.users.get(),
          api.api.v1.admin.roles.get(),
        ]);

        if (!usersResponse.error && usersResponse.data) {
          setUsers(usersResponse.data.users);
        }

        if (!rolesResponse.error && rolesResponse.data) {
          setRoles(rolesResponse.data.roles);
        }
      } catch (error) {
        console.error("Failed to fetch data:", error);
      } finally {
        setLoading(false);
      }
    }

    fetchData();
  }, []);

  const assignRole = async (userId: string, roleId: string) => {
    const { error } = await api.api.v1.admin.users[userId].roles.post({
      roleId,
    });

    if (!error) {
      alert("Role assigned successfully!");
    } else {
      alert("Failed to assign role");
    }
  };

  const removeRole = async (userId: string, roleId: string) => {
    const { error } = await api.api.v1.admin.users[userId].roles[roleId].delete();

    if (!error) {
      alert("Role removed successfully!");
    } else {
      alert("Failed to remove role");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="text-slate-400">Loading users...</div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 backdrop-blur-sm">
      <div className="p-6 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <Users className="h-6 w-6 text-cyan-400" />
          <h2 className="text-xl font-bold text-white">Users Management</h2>
        </div>
      </div>

      <div className="p-6">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-800">
                <th className="text-left p-3 text-sm font-medium text-slate-400">
                  User
                </th>
                <th className="text-left p-3 text-sm font-medium text-slate-400">
                  Email
                </th>
                <th className="text-left p-3 text-sm font-medium text-slate-400">
                  Status
                </th>
                {hasPermission("admin.users.write") && (
                  <th className="text-left p-3 text-sm font-medium text-slate-400">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} className="border-b border-slate-800/50">
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <div className="h-8 w-8 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 flex items-center justify-center text-white text-sm font-medium">
                        {user.name?.[0] || user.email[0].toUpperCase()}
                      </div>
                      <span className="text-white font-medium">
                        {user.name || "No name"}
                      </span>
                    </div>
                  </td>
                  <td className="p-3 text-slate-300">{user.email}</td>
                  <td className="p-3">
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ${
                        user.emailVerified
                          ? "bg-green-500/10 border border-green-500/20 text-green-400"
                          : "bg-yellow-500/10 border border-yellow-500/20 text-yellow-400"
                      }`}
                    >
                      {user.emailVerified ? "Verified" : "Pending"}
                    </span>
                  </td>
                  {hasPermission("admin.users.write") && (
                    <td className="p-3">
                      <div className="flex gap-2">
                        <select
                          onChange={(e) => assignRole(user.id, e.target.value)}
                          className="rounded-lg border border-slate-700 bg-slate-800/50 px-3 py-1 text-sm text-white focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                          defaultValue=""
                        >
                          <option value="" disabled>
                            Assign role...
                          </option>
                          {roles.map((role) => (
                            <option key={role.id} value={role.id}>
                              {role.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
