const PERMISSION_ACTIONS = ["view", "create", "edit", "delete"];

const normalizeModuleName = (value) =>
  String(value || "").trim().toLowerCase();

const toPermissionMap = (rows = []) => {
  const map = new Map();

  for (const row of Array.isArray(rows) ? rows : []) {
    const moduleKey = normalizeModuleName(row?.module);
    if (!moduleKey) continue;

    map.set(
      moduleKey,
      PERMISSION_ACTIONS.reduce((acc, action) => {
        acc[action] = row?.[action] === true;
        return acc;
      }, {})
    );
  }

  return map;
};

const permissionRowsEqual = (a = [], b = []) => {
  const left = toPermissionMap(a);
  const right = toPermissionMap(b);
  const moduleKeys = new Set([...left.keys(), ...right.keys()]);

  for (const moduleKey of moduleKeys) {
    const leftRow = left.get(moduleKey);
    const rightRow = right.get(moduleKey);

    for (const action of PERMISSION_ACTIONS) {
      const leftVal = leftRow?.[action] === true;
      const rightVal = rightRow?.[action] === true;
      if (leftVal !== rightVal) return false;
    }
  }

  return true;
};

module.exports = {
  PERMISSION_ACTIONS,
  normalizeModuleName,
  permissionRowsEqual,
};
