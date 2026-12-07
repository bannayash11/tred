import { DataTypes, Op } from 'sequelize';
import crypto from 'crypto';
import { sequelize } from '../utils/sequelize.js';

export const uuidPk = {
  type: DataTypes.CHAR(36),
  primaryKey: true,
  defaultValue: () => crypto.randomUUID()
};

export function flattenSet(update = {}) {
  if (!update || typeof update !== 'object') return {};
  if (update.$set && typeof update.$set === 'object') {
    const out = { ...update.$set };
    if (update.$unset && typeof update.$unset === 'object') {
      for (const key of Object.keys(update.$unset)) out[key] = null;
    }
    return out;
  }
  if (update.$setOnInsert && typeof update.$setOnInsert === 'object') {
    return { ...update.$setOnInsert };
  }
  const out = { ...update };
  delete out.$set;
  delete out.$unset;
  delete out.$setOnInsert;
  return out;
}

function convertValue(value) {
  if (value instanceof RegExp) {
    return { [Op.regexp]: value.source };
  }
  if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
    if (value.$in) return { [Op.in]: value.$in };
    if (value.$nin) return { [Op.notIn]: value.$nin };
    if (value.$ne !== undefined) return { [Op.ne]: value.$ne };
    if (value.$gt !== undefined) return { [Op.gt]: value.$gt };
    if (value.$gte !== undefined) return { [Op.gte]: value.$gte };
    if (value.$lt !== undefined) return { [Op.lt]: value.$lt };
    if (value.$lte !== undefined) return { [Op.lte]: value.$lte };
    if (value.$regex) return { [Op.regexp]: value.$regex };
  }
  return value;
}

function jsonPathWhere(column, jsonPath, value) {
  const converted = convertValue(value);
  return sequelize.where(
    sequelize.fn('JSON_UNQUOTE', sequelize.fn('JSON_EXTRACT', sequelize.col(column), jsonPath)),
    converted
  );
}

export function normalizeWhere(filter = {}) {
  if (!filter || typeof filter === 'string') return {};
  if (filter[Op.or] || filter[Op.and]) return filter;

  const where = {};
  const ands = [];

  for (const [key, value] of Object.entries(filter)) {
    if (key === '$or') {
      where[Op.or] = value.map((v) => normalizeWhere(v));
      continue;
    }
    if (key === '$and') {
      ands.push(...value.map((v) => normalizeWhere(v)));
      continue;
    }
    if (key === '_id') {
      where.id = convertValue(value);
      continue;
    }
    if (key.includes('.')) {
      const [root, ...rest] = key.split('.');
      ands.push(jsonPathWhere(root, `$.${rest.join('.')}`, value));
      continue;
    }
    where[key] = convertValue(value);
  }

  if (ands.length) {
    where[Op.and] = [...(where[Op.and] || []), ...ands];
  }
  return where;
}

function parseSelect(select, { defaultExclude = [] } = {}) {
  if (!select) {
    return defaultExclude.length ? { exclude: defaultExclude } : undefined;
  }
  const parts = String(select)
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const exclude = [...defaultExclude];
  const only = [];
  let hasPlus = false;

  for (const part of parts) {
    if (part.startsWith('+')) {
      hasPlus = true;
      const field = part.slice(1).split('.')[0];
      const idx = exclude.indexOf(field);
      if (idx >= 0) exclude.splice(idx, 1);
    } else if (part.startsWith('-')) {
      exclude.push(part.slice(1).split('.')[0]);
    } else {
      only.push(part.split('.')[0]);
    }
  }

  if (only.length && !hasPlus && !parts.some((p) => p.startsWith('-'))) {
    return only;
  }
  return { exclude: [...new Set(exclude)] };
}

function needsUnscoped(select) {
  if (!select) return false;
  const s = String(select);
  return (
    s.includes('+') ||
    /\bpassword\b/.test(s) ||
    s.includes('pendingByokCipher') ||
    s.includes('secretsCipher') ||
    s.includes('sessionCipher')
  );
}

function toOrder(sort) {
  if (!sort) return undefined;
  if (Array.isArray(sort)) return sort;
  return Object.entries(sort).map(([k, v]) => [
    k === '_id' ? 'id' : k,
    v === -1 || v === 'desc' || v === 'DESC' ? 'DESC' : 'ASC'
  ]);
}

function isSequelizeFindOptions(args) {
  if (!args || typeof args !== 'object') return false;
  return (
    Object.prototype.hasOwnProperty.call(args, 'where') ||
    Object.prototype.hasOwnProperty.call(args, 'include') ||
    Object.prototype.hasOwnProperty.call(args, 'order') ||
    Object.prototype.hasOwnProperty.call(args, 'attributes') ||
    Object.prototype.hasOwnProperty.call(args, 'transaction') ||
    Object.prototype.hasOwnProperty.call(args, 'raw')
  );
}

function applyDottedUpdate(row, key, val, jsonFields) {
  if (key.includes('.')) {
    const [root, ...rest] = key.split('.');
    const cur = { ...(row.get(root) || {}) };
    let cursor = cur;
    for (let i = 0; i < rest.length - 1; i++) {
      cursor[rest[i]] = { ...(cursor[rest[i]] || {}) };
      cursor = cursor[rest[i]];
    }
    cursor[rest[rest.length - 1]] = val;
    row.set(root, cur);
    row.changed(root, true);
    return;
  }
  row.set(key, val);
  if (jsonFields.includes(key) || (val && typeof val === 'object')) {
    row.changed(key, true);
  }
}

function makeThenable(executor) {
  const state = {
    selectStr: null,
    sort: null,
    skip: 0,
    limit: null,
    lean: false
  };

  const chain = {
    select(s) {
      state.selectStr = s;
      return chain;
    },
    sort(s) {
      state.sort = s;
      return chain;
    },
    skip(n) {
      state.skip = n;
      return chain;
    },
    limit(n) {
      state.limit = n;
      return chain;
    },
    lean() {
      state.lean = true;
      return chain;
    },
    then(resolve, reject) {
      return Promise.resolve()
        .then(() => executor(state))
        .then((rows) => {
          if (!state.lean) return rows;
          if (Array.isArray(rows)) {
            return rows.map((r) => (r && typeof r.toObject === 'function' ? r.toObject() : r));
          }
          return rows && typeof rows.toObject === 'function' ? rows.toObject() : rows;
        })
        .then(resolve, reject);
    },
    catch(reject) {
      return chain.then(undefined, reject);
    }
  };
  return chain;
}

function plainWhereFromFilter(filter = {}) {
  const clean = {};
  for (const [k, v] of Object.entries(filter || {})) {
    if (typeof k === 'string' && !k.startsWith('$') && !k.includes('.')) {
      clean[k] = v;
    }
  }
  return clean;
}

export function applyMongoCompat(Model, jsonFields = [], { defaultExclude = [] } = {}) {
  Model.prototype.toObject = function toObject() {
    const plain = this.get({ plain: true });
    plain._id = plain.id;
    return plain;
  };

  const prevToJSON = Model.prototype.toJSON;
  Model.prototype.toJSON = function toJSON() {
    const plain = prevToJSON ? prevToJSON.call(this) : this.get({ plain: true });
    plain._id = plain.id;
    return plain;
  };

  Object.defineProperty(Model.prototype, '_id', {
    get() {
      return this.getDataValue('id');
    },
    set(v) {
      this.setDataValue('id', v);
    },
    configurable: true
  });

  if (jsonFields.length) {
    const originalSave = Model.prototype.save;
    Model.prototype.save = function save(options) {
      for (const field of jsonFields) {
        if (this.getDataValue(field) !== undefined) this.changed(field, true);
      }
      return originalSave.call(this, options);
    };
  }

  const _findOne = Model.findOne.bind(Model);
  const _findAll = Model.findAll.bind(Model);
  const _count = Model.count.bind(Model);
  const _create = Model.create.bind(Model);

  Model.findOne = function findOneCompat(filter = {}, options = {}) {
    return makeThenable(async (state) => {
      const select = state.selectStr;
      const useUnscoped = needsUnscoped(select);
      const attrs = parseSelect(select, { defaultExclude });
      const opts = isSequelizeFindOptions(filter)
        ? { ...filter, ...options }
        : { where: normalizeWhere(filter), ...options };
      if (attrs) opts.attributes = attrs;
      if (state.sort) opts.order = toOrder(state.sort);
      if (useUnscoped) return Model.unscoped().findOne(opts);
      return _findOne(opts);
    });
  };

  Model.find = function findCompat(filter = {}, options = {}) {
    return makeThenable(async (state) => {
      const select = state.selectStr;
      const useUnscoped = needsUnscoped(select);
      const attrs = parseSelect(select, { defaultExclude });
      const opts = isSequelizeFindOptions(filter)
        ? { ...filter, ...options }
        : { where: normalizeWhere(filter), ...options };
      if (attrs) opts.attributes = attrs;
      if (state.sort) opts.order = toOrder(state.sort);
      if (state.skip) opts.offset = state.skip;
      if (state.limit != null) opts.limit = state.limit;
      if (useUnscoped) return Model.unscoped().findAll(opts);
      return _findAll(opts);
    });
  };

  Model.countDocuments = function countDocuments(filter = {}) {
    if (isSequelizeFindOptions(filter)) return _count(filter);
    return _count({ where: normalizeWhere(filter) });
  };

  Model.insertMany = async function insertMany(docs = []) {
    return Model.bulkCreate(docs);
  };

  Model.findById = function findById(id) {
    return makeThenable(async (state) => {
      const select = state.selectStr;
      const useUnscoped = needsUnscoped(select);
      const attrs = parseSelect(select, { defaultExclude });
      const opts = {};
      if (attrs) opts.attributes = attrs;
      if (useUnscoped) return Model.unscoped().findByPk(id, opts);
      return Model.findByPk(id, opts);
    });
  };

  Model.findByIdAndDelete = async function findByIdAndDelete(id) {
    const row = await Model.findByPk(id);
    if (!row) return null;
    await row.destroy();
    return row;
  };

  Model.findByIdAndUpdate = async function findByIdAndUpdate(id, update, options = {}) {
    const row = await Model.unscoped().findByPk(id);
    if (!row) return null;
    const payload = flattenSet(update);
    for (const [key, val] of Object.entries(payload)) {
      applyDottedUpdate(row, key, val, jsonFields);
    }
    await row.save();
    return options.new === false ? row : row.reload();
  };

  Model.findOneAndUpdate = function findOneAndUpdate(filter, update, options = {}) {
    return makeThenable(async (state) => {
      const where = isSequelizeFindOptions(filter) ? filter.where : normalizeWhere(filter);
      let row = await Model.unscoped().findOne({ where });
      const payload = flattenSet(update);

      if (!row) {
        if (!options.upsert) return null;
        const clean = { ...plainWhereFromFilter(filter), ...payload };
        row = await _create(clean);
      } else if (!(update?.$setOnInsert && !update.$set)) {
        for (const [key, val] of Object.entries(payload)) {
          applyDottedUpdate(row, key, val, jsonFields);
        }
        await row.save();
        if (options.new !== false) row = await row.reload();
      }

      const select = state.selectStr || options.select;
      if (select && needsUnscoped(select)) {
        const attrs = parseSelect(select, { defaultExclude });
        return Model.unscoped().findByPk(row.id, attrs ? { attributes: attrs } : undefined);
      }
      if (needsUnscoped(select)) {
        return Model.unscoped().findByPk(row.id);
      }
      return row;
    });
  };

  Model.updateOne = async function updateOne(filter, update) {
    const row = await Model.findOneAndUpdate(filter, update, { new: true });
    return { acknowledged: true, modifiedCount: row ? 1 : 0 };
  };
}

export { Op };
