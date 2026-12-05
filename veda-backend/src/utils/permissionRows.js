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

  if (left.size !== right.size) return false;

  for (const [moduleKey, leftRow] of left) {
    const rightRow = right.get(moduleKey);
    if (!rightRow) return false;

    for (const action of PERMISSION_ACTIONS) {
      if (leftRow[action] !== rightRow[action]) return false;
    }
  }

  return true;
};

module.exports = {
  PERMISSION_ACTIONS,
  normalizeModuleName,
  permissionRowsEqual,
};
