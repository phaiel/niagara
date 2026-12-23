// Configuration writes. They change registry records only, never physical equipment. Rules live in rules.js.
const seedModel = JSON.parse(ASSETS['/system.json'].body);

async function readConfiguration(env) {
  const saved = await read(env, 'SELECT revision,document FROM model_configuration WHERE id=1');
  return saved
    ? {model: JSON.parse(saved.document), revision: saved.revision}
    : {model: structuredClone(seedModel), revision: 0};
}

// The stored record a POST or PATCH would produce, or an ApiError. Nothing is written.
function mutationCandidate(model, collection, rid, body, method) {
  const definition = CONTRACT.mutations[collection];
  if (!definition) {
    fail('method_not_allowed', 'Resource is read-only.', 'Only configuration resources accept POST or PATCH.', 405);
  }
  if (!isObject(body)) invalid('Request must be a JSON object.');
  checkPrivate(body);
  const existing = rid ? find(model, collection, rid) : undefined;
  if (method === 'PATCH' && !existing) fail('not_found', 'Resource not found.', 'Retrieve the resource first.', 404);
  const changes = {...body};
  if (method === 'POST') delete changes.id;
  const unknown = Object.keys(changes).find(k => !Object.hasOwn(definition.fields, k));
  if (unknown) invalid('Unknown or read-only field: ' + unknown);
  const id = rid || body.id || (collection === 'connections' ? `${body.from_port_id}>${body.to_port_id}` : undefined);
  if (method === 'POST' && find(model, collection, id)) {
    fail('resource_exists', 'A resource with this ID already exists.', 'GET or PATCH the existing resource.', 409);
  }
  const current = existing ? fieldsOf(collection, existing) : {};
  for (const key of existing ? definition.immutable : []) {
    if (Object.hasOwn(changes, key) && !sameJson(changes[key], current[key])) {
      invalid(`Immutable field: ${key}; create a new resource to preserve history.`);
    }
  }
  const data = {...structuredClone(definition.defaults), ...current, ...changes};
  checkRecord(model, collection, id, data);
  return {...existing, id, ...Object.fromEntries(Object.entries(data).map(([k, v]) => [storedName(k), v]))};
}

function mutationPreview(collection, record) {
  const resource = canonical(collection, record);
  return projectionEnvelope('simulation_' + utf64(collection + ':' + record.id), 'configuration_simulation', {
    live_mode: false,
    simulated: true,
    valid: true,
    resource,
    ...(collection === 'connections' ? {connection: resource} : {}),
    explanation: 'Valid configuration. No model or physical equipment was changed.',
  });
}

async function readBody(req) {
  const tooLarge = () => fail('body_too_large', 'Body exceeds 32 KiB.', 'Submit one resource.', 413);
  if (Number(req.headers.get('Content-Length') || 0) > RULES.max_body_bytes) tooLarge();
  const raw = await req.text();
  if (encoder.encode(raw).length > RULES.max_body_bytes) tooLarge();
  try {
    return JSON.parse(raw);
  } catch {
    return fail('invalid_json', 'Malformed JSON.', 'Send an application/json request body.');
  }
}

async function saveModel(env, model, revision) {
  const document = JSON.stringify(model);
  const result = revision
    ? await write(
        env,
        'UPDATE model_configuration SET revision=revision+1,document=? WHERE id=1 AND revision=?',
        document,
        revision,
      )
    : await write(
        env,
        'INSERT INTO model_configuration(id,revision,document) VALUES(1,1,?) ON CONFLICT(id) DO NOTHING',
        document,
      );
  if (!result.meta?.changes) {
    fail('write_conflict', 'Configuration changed concurrently.', 'Re-read and retry the scoped mutation.', 409);
  }
}

async function mutateConfig(req, env, url, collection, rid, config) {
  const params = url.searchParams;
  if ([...params.keys()].some(k => k !== 'simulate') || !['true', 'false', null].includes(params.get('simulate'))) {
    fail('invalid_parameter', 'Only simulate=true or false is supported.', 'Consult OpenAPI.');
  }
  assertSameOrigin(req, env, url);
  const {model, revision} = config;
  const record = mutationCandidate(model, collection, rid, await readBody(req), req.method);
  if (params.get('simulate') === 'true') return apiResponse(mutationPreview(collection, record));
  const show = (r, m) => expand(collection, canonical(collection, r), new URLSearchParams(), m);
  const existing = find(model, collection, record.id);
  if (existing && sameJson(existing, record)) return apiResponse(show(existing, model));
  const at = new Date().toISOString();
  record.created_at = existing ? (existing.created_at ?? null) : at;
  record.updated_at = at;
  const next = {...model, [collection]: [...model[collection].filter(x => x.id !== record.id), record]};
  await saveModel(env, next, revision);
  return apiResponse(show(record, next), req.method === 'POST' ? 201 : 200);
}
