export function isDuplicateKeyError(err) {
  if (!err) return false;
  if (err.code === 11000 || err.code === 'ER_DUP_ENTRY' || err.errno === 1062) return true;
  if (err.name === 'SequelizeUniqueConstraintError') return true;
  const parent = err.parent || err.original;
  if (parent && (parent.code === 'ER_DUP_ENTRY' || parent.errno === 1062)) return true;
  return false;
}
