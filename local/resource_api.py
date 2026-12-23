"""Storage-independent resource selection, graph traversal and interval inference."""
COLLECTIONS = ["assets","ports","connections","rooms","zones","signals","sources","circuits","calculations","interval_profiles","views","source_panels"]
FILTERS = ["id","asset_id","zone_id","room_id","manifold_id","source_id","kind","medium","direction","data_type","from_port","to_port","operation"]
AGGREGATES = ["avg","min","max","count"]
def catalog():
    return dict(version=1,collections=COLLECTIONS,filters=FILTERS,aggregates=AGGREGATES,operations=["difference","water_heat","sum"],queries=dict(resources="/api/v1/resources?types=assets,signals",resource="/api/v1/resources/{collection}/{id}",graph="/api/v1/graph?root={asset_id}&depth=2",observations="/api/v1/observations?signals={ids}",latest="/api/v1/observations/latest?signals={ids}",series="/api/v1/observations/series?signals={ids}&hours=24&aggregate=avg",events="/api/v1/events?signals={ids}&kind=transition",intervals="/api/v1/intervals?profile={id}",sources="/api/v1/sources/status"))
def csv(s): return [v for v in (s or "").split(",") if v]
def bounded(s,default,minimum,maximum): return max(minimum,min(maximum,int(s or default)))
def resources(m,path,p):
    types=[path[0]] if path else csv(p.get("types")) if "types" in p else COLLECTIONS
    if not types or any(t not in COLLECTIONS for t in types) or len(path)>2:return {"error":"Unknown collection"},404
    if len(path)==2:
        r=next((r for r in m.get(types[0],[]) if r["id"]==path[1]),None)
        return (r,200) if r else ({"error":"Unknown resource"},404)
    offset=bounded(p.get("offset"),0,0,1000000);limit=bounded(p.get("limit"),1000,1,1000)
    out={t:[r for r in m.get(t,[]) if all(k not in p or str(r.get(k)) in csv(p[k]) for k in FILTERS)][offset:offset+limit] for t in types}
    return (dict(items=out[types[0]],offset=offset,limit=limit) if path else out),200
def graph(m,p):
    root=p.get("root");depth=bounded(p.get("depth"),2,0,10);kinds=csv(p.get("kind"));ports={x["id"]:x["asset_id"] for x in m["ports"]}
    if root and not any(a["id"]==root for a in m["assets"]):return {"error":"Unknown asset"},404
    edges=[e for e in m["connections"] if not kinds or e["kind"] in kinds];ids={root} if root else {a["id"] for a in m["assets"]}
    for _ in range(depth if root else 0):
        ids=ids|{v for e in edges for v in (ports.get(e["from_port"]),ports.get(e["to_port"])) if ports.get(e["from_port"]) in ids or ports.get(e["to_port"]) in ids}
    return dict(assets=[a for a in m["assets"] if a["id"] in ids],ports=[a for a in m["ports"] if a["asset_id"] in ids],connections=[e for e in edges if ports.get(e["from_port"]) in ids and ports.get(e["to_port"]) in ids]),200
def interval_query(rows,profile):
    """Query time-aligned observations, preserving incomplete/unknown gaps."""
    active=profile["state_signal"];counter=profile.get("counter_signal");pairs={}
    for r in sorted(rows,key=lambda r:r["time"]):pairs.setdefault(r["time"],{})[r["signal_id"]]=r
    old=None;old_count=None;start=None;cycles=[]
    for at,r in pairs.items():
        a=r.get(active,{});n=r.get(counter,{}) if counter else {}
        state=a.get("value_bool") if a.get("quality")=="good" else None
        count=n.get("value_number") if n.get("quality")=="good" else None
        delta=count-old_count if count is not None and old_count is not None else None
        gap=old is None or state is None or old[1] is None or (at-old[0]).total_seconds()>profile["max_gap_seconds"] or bool(counter and (delta is None or delta<0 or delta>1 or delta==1 and old[1]==state))
        if gap:
            if start:cycles.append(dict(start,stop_time=at,duration_seconds=None,completeness="gap"))
            start=dict(start_time=at,completeness="partial") if state is True else None
        elif state is True and old[1] is False:start=dict(start_time=at,completeness="observed")
        elif state is False and old[1] is True and start:
            cycles.append(dict(start,stop_time=at,duration_seconds=(at-start["start_time"]).total_seconds() if start["completeness"]=="observed" else None));start=None
        old=(at,state);old_count=count
    if start:cycles.append(dict(start,stop_time=None,duration_seconds=None))
    measured=[c["duration_seconds"] for c in cycles if c["completeness"]=="observed" and c["duration_seconds"] is not None]
    return dict(profile=profile["id"],cycles=list(reversed(cycles))[:200],summary=dict(count=len(measured),avg_minutes=sum(measured)/len(measured)/60 if measured else None,short_cycles=sum(d<profile["short_seconds"] for d in measured)))
