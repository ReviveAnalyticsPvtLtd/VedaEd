import { checkModuleViewAccess, normalizeModuleKey } from "./permissions";
import { getSidebarModules } from "../config/modules";
import {
  PERMISSION_MODULES,
  buildEmptyPermissions,
  mergePermissionModules,
} from "../superadmin-front/identity-access/constants";

describe("Receptionist module permission separation", () => {
  test("Receptionist is included in SuperAdmin PERMISSION_MODULES and buildEmptyPermissions", () => {
    expect(PERMISSION_MODULES).toContain("Receptionist");
    const rows = buildEmptyPermissions();
    expect(rows.some((r) => r.module === "Receptionist")).toBe(true);
  });

  test("mergePermissionModules adds Receptionist when editing a legacy admin record", () => {
    const legacyPermissions = [
      { module: "Admission", view: true, create: false, edit: false, delete: false },
      { module: "SIS", view: true, create: true, edit: true, delete: false },
    ];
    const merged = mergePermissionModules(legacyPermissions);
    const receptionistRow = merged.find((r) => r.module === "Receptionist");
    const admissionRow = merged.find((r) => r.module === "Admission");

    expect(receptionistRow).toEqual({
      module: "Receptionist",
      view: false,
      create: false,
      edit: false,
      delete: false,
    });
    expect(admissionRow.view).toBe(true);
  });

  test("normalizeModuleKey keeps Receptionist and Admission distinct", () => {
    expect(normalizeModuleKey("Receptionist")).toBe("receptionist");
    expect(normalizeModuleKey("Admission")).toBe("admission");
  });

  test("Admin with Admission only does not see Receptionist in sidebar", () => {
    const context = {
      role: "admin",
      schoolEntitlements: { admission: true, receptionist: false },
      platformPermissions: [
        { module: "Admission", view: true, create: true, edit: true, delete: false },
        { module: "Receptionist", view: false, create: false, edit: false, delete: false },
      ],
    };

    const sidebarModules = getSidebarModules("admin", (name) =>
      checkModuleViewAccess(context, name)
    );
    const names = sidebarModules.map((m) => m.name);

    expect(names).toContain("Admission");
    expect(names).not.toContain("Receptionist");
  });

  test("Admin granted Receptionist permission sees Receptionist in sidebar", () => {
    const context = {
      role: "admin",
      schoolEntitlements: { admission: false, receptionist: true },
      platformPermissions: [
        { module: "Admission", view: false, create: false, edit: false, delete: false },
        { module: "Receptionist", view: true, create: false, edit: false, delete: false },
      ],
    };

    const sidebarModules = getSidebarModules("admin", (name) =>
      checkModuleViewAccess(context, name)
    );
    const names = sidebarModules.map((m) => m.name);

    expect(names).toContain("Receptionist");
    expect(names).not.toContain("Admission");
  });
});
