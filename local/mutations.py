"""Configuration registry mutation validation shared with the hosted contract."""
import copy,datetime as dt,json,re
import api
ALIASES={"from_port_id":"from_port","to_port_id":"to_port","state_signal_id":"state_signal","counter_signal_id":"counter_signal","context_signal_id":"context_signal","metadata":"meta"}
PRIVATE=re.compile(r"^(access_token|refresh_token|client_secret|token|password|secret|authorization|api_key|private_key|credentials|__proto__|constructor|prototype)$",re.I)
def invalid(message):api.fail("invalid_body",message,"Use the documented request schema and existing resource IDs.",422)
def safe(v):
    if isinstance(v,dict):
        for k,x in v.items():
            if PRIVATE.match(k):invalid("Secret or reserved field: "+k)
            safe(x)
    elif isinstance(v,list):
        for x in v:safe(x)
def field(v,s,m,k):
    if v is None and s.get("nullable"):return
    t=s["type"]
    ok={"string":lambda:isinstance(v,str) and s.get("minLength",0)<=len(v)<=512,"boolean":lambda:type(v) is bool,"integer":lambda:type(v) is int and s["minimum"]<=v<=s["maximum"],"object":lambda:isinstance(v,dict),"array":lambda:isinstance(v,list) and s.get("minItems",0)<=len(v)<=s.get("maxItems",100)}[t]()
    if not ok or "enum" in s and v not in s["enum"]:invalid("Invalid "+k)
    if "x-reference" in s and not any(r["id"]==v for r in m[s["x-reference"]]):invalid("Unknown "+k+": "+str(v))
    if "items" in s:
        for x in v:field(x,s["items"],m,k)
    if isinstance(s.get("additionalProperties"),dict):
        for x in v.values():field(x,s["additionalProperties"],m,k)
    safe(v)
def candidate(m,coll,rid,body,method):
    d=api.CONTRACT["mutations"].get(coll)
    if not d:api.fail("method_not_allowed","Resource is read-only.","Only configuration resources accept POST or PATCH.",405)
    if not isinstance(body,dict):invalid("Request must be a JSON object.")
    safe(body)
    existing=next((r for r in m[coll] if r["id"]==rid),None) if rid else None
    if method=="PATCH" and not existing:api.fail("not_found","Resource not found.","Retrieve the resource first.",404)
    id=rid or body.get("id") or (str(body["from_port_id"])+">"+str(body["to_port_id"]) if coll=="connections" and body.get("from_port_id") and body.get("to_port_id") else None)
    if not isinstance(id,str) or not re.fullmatch(r"[A-Za-z0-9_.:>\-]{1,180}",id):invalid("Valid stable ID required.")
    if method=="POST" and any(x["id"]==id for x in m[coll]):api.fail("resource_exists","A resource with this ID already exists.","GET or PATCH the existing resource.",409)
    original={k:existing[ALIASES.get(k,k)] for k in d["fields"] if existing and ALIASES.get(k,k) in existing}
    data=copy.deepcopy(d["defaults"])|original
    for k,v in body.items():
        if k=="id" and method=="POST":continue
        if k not in d["fields"]:invalid("Unknown or read-only field: "+k)
        if existing and k in d["immutable"] and v!=original.get(k):invalid("Immutable field: "+k+"; create a new resource to preserve history.")
        data[k]=v
    for k in d["required"]:
        if data.get(k) is None:invalid("Missing "+k)
    for k,v in data.items():field(v,d["fields"][k],m,k)
    if coll=="connections":
        api.simulate(m,data)
        if any(c["id"]!=id and c["from_port"]==data["from_port_id"] and c["to_port"]==data["to_port_id"] and c["kind"]==data["kind"] for c in m["connections"]):api.fail("resource_exists","Connection already exists.","Use its ID.",409)
    if coll=="zones" and data["metadata"].get("emitter_id") and not any(a["id"]==data["metadata"]["emitter_id"] for a in m["assets"]):invalid("Unknown emitter_id.")
    if coll=="signals":
        binding=data["binding"]
        if set(binding)-set(("topic","encoding","field","scale","offset","entity_id","attribute","value_map","unit","feature","property","availability_topic")):invalid("Unsupported signal binding field.")
        if data["source_id"]=="viessmann" and not re.fullmatch(r"[^|]+\|[^|]+",str(data["metadata"].get("feature",""))):invalid("Viessmann signals require metadata.feature in feature|property format.")
        if data["source_id"]=="mqtt" and "topic" in binding and (not isinstance(binding["topic"],str) or re.search(r"[+#]",binding["topic"])):invalid("MQTT topic must be exact.")
        for k in ("scale","offset"):
            if k in binding and (type(binding[k]) not in (int,float) or not __import__('math').isfinite(binding[k])):invalid("Binding scale and offset must be finite numbers.")
    if coll=="calculations":
        output=next((s for s in m["signals"] if s["id"]==id),None);length={"difference":2,"water_heat":3}.get(data["operation"])
        if not output or output["source_id"]!="derived" or output["data_type"]!="number" or any(next(s for s in m["signals"] if s["id"]==x)["data_type"]!="number" for x in data["inputs"]) or length and len(data["inputs"])!=length or len(set(data["inputs"]))!=len(data["inputs"]):invalid("Calculation requires a numeric derived output signal and valid numeric inputs.")
        graph={c["id"]:c["inputs"] for c in m["calculations"] if c["id"]!=id}|{id:data["inputs"]}
        def visit(x,seen):
            if x in seen:invalid("Calculation dependency cycle.")
            for y in graph.get(x,[]):visit(y,seen|{x})
        visit(id,set())
    if coll=="interval_profiles":
        def lookup(x):return next((s["data_type"] for s in m["signals"] if s["id"]==x),None)
        if lookup(data["state_signal_id"])!="boolean" or data["counter_signal_id"] and lookup(data["counter_signal_id"])!="number" or data["context_signal_id"] and lookup(data["context_signal_id"])!="number":invalid("Interval state must be boolean; counter/context must be numeric.")
    return dict(existing or {},id=id)|{ALIASES.get(k,k):v for k,v in data.items()}
def preview(coll,record):
    r=api.canonical(coll,record)
    return api.projection("simulation_"+api.encode(coll+":"+record["id"]),"configuration_simulation",live_mode=False,simulated=True,valid=True,resource=r,**({"connection":r} if coll=="connections" else {}),explanation="Valid configuration. No model or physical equipment was changed.")
# SQL mirror only tables needed by telemetry FKs and Grafana; no deletion.
COLUMNS={
 "assets":("asset",["id","name","kind","meta","provisional"]),
 "ports":("port",["id","asset_id","name","medium","direction"]),
 "connections":("connection",["id","from_port","to_port","kind","provisional","meta"]),
 "rooms":("room",["id","name","floor","meta","provisional"]),
 "zones":("zone",["id","name","room_id","manifold_id","thermostat_id","valve_id","meta","provisional"]),
 "signals":("signal",["id","asset_id","zone_id","label","data_type","unit","expected_seconds","source_id","binding","meta"]),
 "sources":("source",["id","label","kind"])
}
def mirror(c,coll,r):
    if coll not in COLUMNS:return
    from psycopg.types.json import Jsonb
    table,cols=COLUMNS[coll]
    values=[Jsonb(r.get(k,{})) if k in ("meta","binding") else r.get(k) for k in cols]
    c.execute("INSERT INTO "+table+"("+",".join(cols)+") VALUES("+",".join(["%s"]*len(cols))+") ON CONFLICT(id) DO UPDATE SET "+",".join(k+"=excluded."+k for k in cols if k!="id"),values)
def persist(c,m,coll,record,method):
    from psycopg.types.json import Jsonb
    existing=next((x for x in m[coll] if x["id"]==record["id"]),None)
    if existing==record:return api.expand(coll,api.canonical(coll,record),{},m)
    at=dt.datetime.now(dt.timezone.utc).isoformat()
    record["created_at"]=existing.get("created_at") if existing else at
    record["updated_at"]=at
    next_model=copy.deepcopy(m)
    next_model[coll]=[x for x in next_model[coll] if x["id"]!=record["id"]]+[record]
    # Runtime status lives only in the normalized source table.
    for src in next_model["sources"]:
        for k in ("last_ok","last_contact","last_error"):src.pop(k,None)
    mirror(c,coll,record)
    c.execute("UPDATE model_revision SET revision=revision+1 WHERE id=1")
    c.execute("INSERT INTO model_configuration(id,revision,document) VALUES(1,1,%s) ON CONFLICT(id) DO UPDATE SET revision=model_configuration.revision+1,document=excluded.document",(Jsonb(next_model),))
    return api.expand(coll,api.canonical(coll,record),{},next_model)
