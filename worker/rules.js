// What makes a configuration record, and a whole model, valid. The hosted twin of local/model_rules.py: the vectors
// in tests/contract-vectors.json hold the two together, and every constant comes from the contract.
const RULES = CONTRACT.model;
const STORAGE = RULES.storage_names;
const FORBIDDEN = new Set([...RULES.private_fields, ...RULES.reserved_fields]);
const ID_PATTERN = new RegExp(RULES.id_pattern);
const MAX_STRING = 512;
const RECORD_KEYS = ['id', 'created_at', 'updated_at'];

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const storedName = k => STORAGE[k] || k;
const find = (model, collection, id) => (model[collection] || []).find(r => r.id === id);

function invalid(message) {
  fail('invalid_body', message, 'Use the documented request schema and existing resource IDs.', 422);
}

// JSON equality: key order is irrelevant.
function sameJson(a, b) {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameJson(x, b[i]));
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && sameJson(a[k], b[k]));
  }
  return a === b;
}

function checkPrivate(value) {
  if (Array.isArray(value)) value.forEach(checkPrivate);
  else if (isObject(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (FORBIDDEN.has(key.toLowerCase())) invalid('Secret or reserved field: ' + key);
      checkPrivate(child);
    }
  }
}

const TYPES = {
  string: (v, s) => typeof v === 'string' && v.length >= (s.minLength || 0) && v.length <= MAX_STRING,
  boolean: v => typeof v === 'boolean',
  integer: (v, s) => Number.isInteger(v) && v >= s.minimum && v <= s.maximum,
  object: isObject,
  array: (v, s) => Array.isArray(v) && v.length >= (s.minItems || 0) && v.length <= (s.maxItems || 100),
};

function checkField(value, spec, model, key) {
  if (value === null && spec.nullable) return;
  if (!TYPES[spec.type](value, spec) || (spec.enum && !spec.enum.includes(value))) invalid('Invalid ' + key);
  if (spec['x-reference'] && !find(model, spec['x-reference'], value)) invalid(`Unknown ${key}: ${value}`);
  if (spec.items) value.forEach(v => checkField(v, spec.items, model, key));
  if (isObject(spec.additionalProperties)) {
    Object.values(value).forEach(v => checkField(v, spec.additionalProperties, model, key));
  }
}

const CHECKS = {
  connections(model, id, data) {
    const [from, to] = [data.from_port_id, data.to_port_id].map(p => find(model, 'ports', p));
    const medium = RULES.connection_media[data.kind];
    const compatible =
      from.asset_id !== to.asset_id &&
      from.medium === medium &&
      to.medium === medium &&
      from.direction !== 'in' &&
      to.direction !== 'out';
    if (!compatible) {
      const hint = 'Join an output port to an input port of the same medium on another asset.';
      fail('incompatible_ports', 'Connection endpoints are incompatible.', hint, 422);
    }
    const sameEdge = c => c.id !== id && c.from_port === from.id && c.to_port === to.id && c.kind === data.kind;
    if (model.connections.some(sameEdge)) {
      fail('resource_exists', 'Connection already exists.', 'Use the existing connection ID.', 409);
    }
  },
  zones(model, id, data) {
    const emitter = data.metadata.emitter_id;
    if (emitter && !find(model, 'assets', emitter)) invalid('Unknown emitter_id.');
  },
  signals(model, id, data) {
    const {binding, metadata, source_id: source} = data;
    if (Object.keys(binding).some(k => !RULES.binding_fields.includes(k))) invalid('Unsupported signal binding field.');
    if (source === 'viessmann' && !(typeof metadata.feature === 'string' && /^[^|]+\|[^|]+$/.test(metadata.feature))) {
      invalid('Viessmann signals require metadata.feature in feature|property format.');
    }
    const topic = Object.hasOwn(binding, 'topic') ? binding.topic : '';
    if (source === 'mqtt' && (typeof topic !== 'string' || /[+#]/.test(topic))) invalid('MQTT topic must be exact.');
    if (['scale', 'offset'].some(k => Object.hasOwn(binding, k) && !Number.isFinite(binding[k]))) {
      invalid('Binding scale and offset must be finite numbers.');
    }
  },
  calculations(model, id, data) {
    const output = find(model, 'signals', id);
    const arity = RULES.operation_arity[data.operation];
    const valid =
      output?.source_id === 'derived' &&
      output.data_type === 'number' &&
      data.inputs.every(x => find(model, 'signals', x).data_type === 'number') &&
      (arity === undefined || data.inputs.length === arity) &&
      new Set(data.inputs).size === data.inputs.length;
    if (!valid) invalid('Calculation requires a numeric derived output signal and valid numeric inputs.');
    const graph = new Map(model.calculations.map(c => [c.id, c.inputs]));
    graph.set(id, data.inputs);
    const visit = (node, seen) => {
      if (seen.has(node)) invalid('Calculation dependency cycle.');
      for (const next of graph.get(node) || []) visit(next, new Set([...seen, node]));
    };
    visit(id, new Set());
  },
  interval_profiles(model, id, data) {
    const expected = {state_signal_id: 'boolean', counter_signal_id: 'number', context_signal_id: 'number'};
    const wrong = ([k, type]) => data[k] && find(model, 'signals', data[k]).data_type !== type;
    if (Object.entries(expected).some(wrong))
      invalid('Interval state must be boolean; counter/context must be numeric.');
  },
};

// A stored record's writable fields under their API names.
function fieldsOf(collection, record) {
  const names = Object.keys(CONTRACT.mutations[collection].fields);
  return Object.fromEntries(
    names.filter(k => Object.hasOwn(record, storedName(k))).map(k => [k, record[storedName(k)]]),
  );
}

// Throws an ApiError unless `data` (API field names, defaults applied) is a valid record of `model`.
function checkRecord(model, collection, id, data) {
  const definition = CONTRACT.mutations[collection];
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    invalid('A stable ID is required (letters, digits, dot, underscore, colon, hyphen or >).');
  }
  checkPrivate(data);
  for (const key of definition.required) if (data[key] == null) invalid('Missing ' + key);
  for (const [key, value] of Object.entries(data)) checkField(value, definition.fields[key], model, key);
  CHECKS[collection]?.(model, id, data);
}

// [path, collection, id] for every reference inside a read-only UI definition.
function* references(node, path) {
  const {values, keys} = RULES.read_only_references;
  if (Array.isArray(node)) for (const [i, child] of node.entries()) yield* references(child, `${path}[${i}]`);
  else if (isObject(node)) {
    for (const [key, child] of Object.entries(node)) {
      const here = `${path}.${key}`;
      if (Object.hasOwn(values, key) && child != null) for (const id of [child].flat()) yield [here, values[key], id];
      else if (Object.hasOwn(keys, key)) for (const id of Object.keys(child)) yield [here, keys[key], id];
      else yield* references(child, here);
    }
  }
}

// Every broken rule in a whole model, as readable strings. Empty means valid.
function modelProblems(model) {
  const problems = [];
  for (const [collection, definition] of Object.entries(CONTRACT.mutations)) {
    const seen = new Set();
    const known = new Set([...Object.keys(definition.fields).map(storedName), ...RECORD_KEYS]);
    for (const record of model[collection] || []) {
      const where = `${collection}/${record.id}`;
      if (seen.has(record.id)) problems.push(`${where}: duplicate ID`);
      seen.add(record.id);
      const unknown = Object.keys(record)
        .filter(k => !known.has(k))
        .sort();
      if (unknown.length) problems.push(`${where}: unknown fields [${unknown.join(', ')}]`);
      try {
        checkRecord(model, collection, record.id, {...definition.defaults, ...fieldsOf(collection, record)});
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        problems.push(`${where}: ${error.message}`);
      }
    }
  }
  for (const collection of Object.keys(CONTRACT.collections).filter(c => !CONTRACT.mutations[c])) {
    for (const record of model[collection] || []) {
      for (const [path, target, id] of references(record, `${collection}/${record.id}`)) {
        if (!find(model, target, id)) problems.push(`${path}: unknown ${target} ID ${id}`);
      }
    }
  }
  return problems;
}
