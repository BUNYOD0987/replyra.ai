import { getDb } from "./db";
import { role, permission, rolePermission } from "../drizzle/schema";
import { nanoid } from "nanoid";

/**
 * Seed script for RBAC roles and permissions
 *
 * Run with: bun run packages/db/src/seed-rbac.ts
 */

const db = getDb();

// Define roles
const roles = [
  {
    id: nanoid(),
    name: "admin",
    description: "Administrator with full access to the system",
  },
  {
    id: nanoid(),
    name: "moderator",
    description: "Moderator with limited administrative access",
  },
  {
    id: nanoid(),
    name: "user",
    description: "Regular user with standard access",
  },
];

// Define permissions
const permissions = [
  // Admin permissions
  {
    id: nanoid(),
    name: "admin.access",
    description: "Access to admin panel",
    resource: "admin",
    action: "access",
  },
  {
    id: nanoid(),
    name: "admin.users.read",
    description: "View users in admin panel",
    resource: "admin.users",
    action: "read",
  },
  {
    id: nanoid(),
    name: "admin.users.write",
    description: "Create and update users",
    resource: "admin.users",
    action: "write",
  },
  {
    id: nanoid(),
    name: "admin.users.delete",
    description: "Delete users",
    resource: "admin.users",
    action: "delete",
  },
  {
    id: nanoid(),
    name: "admin.roles.read",
    description: "View roles and permissions",
    resource: "admin.roles",
    action: "read",
  },
  {
    id: nanoid(),
    name: "admin.roles.write",
    description: "Create and update roles",
    resource: "admin.roles",
    action: "write",
  },
  // Content permissions
  {
    id: nanoid(),
    name: "content.read",
    description: "Read content",
    resource: "content",
    action: "read",
  },
  {
    id: nanoid(),
    name: "content.write",
    description: "Create and update content",
    resource: "content",
    action: "write",
  },
  {
    id: nanoid(),
    name: "content.delete",
    description: "Delete content",
    resource: "content",
    action: "delete",
  },
  {
    id: nanoid(),
    name: "content.publish",
    description: "Publish content",
    resource: "content",
    action: "publish",
  },
];

// Define role-permission mappings
const getRolePermissions = () => {
  const adminRole = roles.find((r) => r.name === "admin")!;
  const moderatorRole = roles.find((r) => r.name === "moderator")!;
  const userRole = roles.find((r) => r.name === "user")!;

  return [
    // Admin has all permissions
    ...permissions.map((p) => ({
      roleId: adminRole.id,
      permissionId: p.id,
    })),
    // Moderator has limited admin access and content management
    {
      roleId: moderatorRole.id,
      permissionId: permissions.find((p) => p.name === "admin.access")!.id,
    },
    {
      roleId: moderatorRole.id,
      permissionId: permissions.find((p) => p.name === "admin.users.read")!.id,
    },
    {
      roleId: moderatorRole.id,
      permissionId: permissions.find((p) => p.name === "content.read")!.id,
    },
    {
      roleId: moderatorRole.id,
      permissionId: permissions.find((p) => p.name === "content.write")!.id,
    },
    {
      roleId: moderatorRole.id,
      permissionId: permissions.find((p) => p.name === "content.delete")!.id,
    },
    {
      roleId: moderatorRole.id,
      permissionId: permissions.find((p) => p.name === "content.publish")!.id,
    },
    // User has basic content access
    {
      roleId: userRole.id,
      permissionId: permissions.find((p) => p.name === "content.read")!.id,
    },
    {
      roleId: userRole.id,
      permissionId: permissions.find((p) => p.name === "content.write")!.id,
    },
  ];
};

async function seedRBAC() {
  console.log("🌱 Seeding RBAC data...\n");

  try {
    // Insert roles
    console.log("📝 Inserting roles...");
    await db.insert(role).values(roles).onConflictDoNothing();
    console.log(`✅ Inserted ${roles.length} roles\n`);

    // Insert permissions
    console.log("🔑 Inserting permissions...");
    await db.insert(permission).values(permissions).onConflictDoNothing();
    console.log(`✅ Inserted ${permissions.length} permissions\n`);

    // Insert role-permission mappings
    console.log("🔗 Linking roles and permissions...");
    const rolePermissions = getRolePermissions();
    await db.insert(rolePermission).values(rolePermissions).onConflictDoNothing();
    console.log(`✅ Linked ${rolePermissions.length} role-permission pairs\n`);

    console.log("🎉 RBAC seeding completed successfully!\n");
    console.log("Roles created:");
    roles.forEach((r) => console.log(`  - ${r.name}: ${r.description}`));
    console.log("\nPermissions created:");
    permissions.forEach((p) => console.log(`  - ${p.name}: ${p.description}`));

    process.exit(0);
  } catch (error) {
    console.error("❌ Error seeding RBAC data:", error);
    process.exit(1);
  }
}

seedRBAC();
