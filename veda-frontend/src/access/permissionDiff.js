export const PERMISSION_ACTIONS = ["view", "create", "edit", "delete"];

const normalizeModuleKey = (value) =>
  String(value || "").trim().toLowerCase();

const toPermissionMap = (rows = []) => {
  const map = new Map();

  for (const row of Array.isArray(rows) ? rows : []) {
    const key = normalizeModuleKey(row?.module);
    if (!key) continue;

    map.set(key, {
      module: String(row.module || "").trim(),
      ...PERMISSION_ACTIONS.reduce((acc, action) => {
        acc[action] = row?.[action] === true;
        return acc;
      }, {}),
    });
  }

  return map;
};

export function diffPlatformPermissions(previousRows = [], nextRows = []) {
  const previous = toPermissionMap(previousRows);
  const next = toPermissionMap(nextRows);
  const added = [];
  const removed = [];

  const moduleKeys = new Set([...previous.keys(), ...next.keys()]);

  for (const moduleKey of moduleKeys) {
    const previousRow = previous.get(moduleKey);
    const nextRow = next.get(moduleKey);
    const module = nextRow?.module || previousRow?.module || moduleKey;

    for (const action of PERMISSION_ACTIONS) {
      const hadPermission = previousRow?.[action] === true;
      const hasPermission = nextRow?.[action] === true;

      if (!hadPermission && hasPermission) {
        added.push({ module, action });
      } else if (hadPermission && !hasPermission) {
        removed.push({ module, action });
      }
    }
  }

  return { added, removed, hasChanges: added.length > 0 || removed.length > 0 };
}
