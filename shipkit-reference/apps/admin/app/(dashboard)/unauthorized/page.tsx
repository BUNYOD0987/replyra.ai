import { ShieldX } from "lucide-react";
import Link from "next/link";

export default function UnauthorizedPage() {
  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center px-4">
      <div className="w-full max-w-md text-center">
        {/* Icon */}
        <div className="flex justify-center mb-8">
          <div className="flex h-24 w-24 items-center justify-center rounded-2xl bg-gradient-to-r from-red-500/10 to-orange-500/10 border border-red-500/20">
            <ShieldX className="h-12 w-12 text-red-400" />
          </div>
        </div>

        {/* Title */}
        <h1 className="text-4xl font-bold text-white mb-4">Access Denied</h1>
        <p className="text-lg text-slate-400 mb-8">
          You don't have permission to access the admin panel.
        </p>

        {/* Info */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 backdrop-blur-sm mb-8">
          <p className="text-sm text-slate-300 mb-4">
            Admin access requires one of the following roles:
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <span className="inline-flex items-center rounded-full bg-cyan-500/10 border border-cyan-500/20 px-3 py-1 text-xs font-medium text-cyan-400">
              Admin
            </span>
            <span className="inline-flex items-center rounded-full bg-blue-500/10 border border-blue-500/20 px-3 py-1 text-xs font-medium text-blue-400">
              Moderator
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="space-y-4">
          <Link
            href="/login"
            className="block w-full rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-3 font-medium text-white hover:from-cyan-600 hover:to-blue-700 transition-all"
          >
            Back to Login
          </Link>
          <p className="text-sm text-slate-500">
            Contact your administrator if you believe this is an error
          </p>
        </div>
      </div>
    </div>
  );
}
