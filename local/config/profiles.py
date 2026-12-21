"""Seed bindings: installation-specific choices belong in configuration, not the query or UI engines."""
def configure(m):
    circuits=[
      dict(id="primary",label="Primary",asset_id="boiler",members=["boiler","separator","dirtmag","strainer","weather"]),
      dict(id="radiators",label="Cast iron",asset_id="radman",members=["radman","radpump","radmeter","zvc"],color="#d18745",signals={k:"rad."+k for k in ("supply","return","delta","flow","btu")}),
      dict(id="radiant",label="Underfloor",asset_id="ufman",members=["ufman","mixing","ufmeter","zvcslave"],color="#438dc1",signals={k:"uf."+k for k in ("supply","return","delta","flow","btu")})]
    m["circuits"]=circuits
    # Each signal has semantics independent of its name and vendor.
    for s in m["signals"]:
        if s["zone_id"]:
            s["meta"]["role"]=s["id"].rsplit(".",1)[-1]
        if s["id"] in ("boiler.hours","boiler.starts"):
            s["meta"]["semantic"]="counter"
    m["calculations"]=[]
    for group in ("boiler","rad","uf"):
        m["calculations"].extend([
          dict(id=group+".delta",operation="difference",inputs=[group+".supply",group+".return"],max_age_seconds=120,max_skew_seconds=90,quality="good"),
          dict(id=group+".btu",operation="water_heat",inputs=[group+".flow",group+".supply",group+".return"],max_age_seconds=120,max_skew_seconds=90,quality="estimated")])
    m["calculations"].append(dict(id="system.btu",operation="sum",inputs=["rad.btu","uf.btu"],max_age_seconds=120,max_skew_seconds=90,quality="estimated"))
    m["interval_profiles"]=[dict(id="burner",label="Burner",state_signal="boiler.active",counter_signal="boiler.starts",max_gap_seconds=300,short_seconds=600,context_signal="weather.outdoor")]
    m["views"]=[dict(id="overview",summary=[
      dict(kind="device",asset_id="boiler",metrics=[
        dict(label="Burner",signal="boiler.active",display="state",on="Firing",off="Standby"),
        dict(label="Modulation",signal="boiler.modulation",display="progress",precision=1),
        dict(label="Common supply",signal="boiler.api_supply",precision=1),
        dict(label="Boiler return",signal="boiler.return",precision=1),
        dict(label="Operating hours",signal="boiler.hours",precision=0),
        dict(label="Burner starts",signal="boiler.starts",precision=0,unit="")],
        secondary=dict(asset_id="weather",label="Outdoor temperature",signal="weather.outdoor")),
      dict(kind="allocation",label="Heat delivery",signal="system.btu",collection="circuits",role="btu"),
      dict(kind="demand",label="Heat demand",collection="zones",role="call")],
      chart=dict(label="Thermal activity",series=[
        dict(id="supply",label="Supply",color="#d18745",signal="boiler.api_supply",axis="temperature"),
        dict(id="return",label="Return",color="#438dc1",signal="boiler.return",axis="temperature"),
        dict(id="outdoor",label="Outdoor",color="#78a98d",signal="weather.outdoor",axis="temperature",dash=True),
        dict(id="modulation",label="Modulation",color="#a388c4",signal="boiler.modulation",axis="percent")],axes={"temperature":{"unit":"°F","max":140},"percent":{"unit":"%","max":100}},interval_profile="burner"),
      table=dict(label="Distribution",collection="circuits",columns=[
        dict(label="Supply",role="supply",precision=1,color="heat-color"),
        dict(label="Return",role="return",precision=1,color="return-color"),
        dict(label="ΔT",role="delta",precision=1),dict(label="Flow",role="flow",precision=2),dict(label="Demand",role="demand")])),
      dict(id="analytics",interval_profile="burner",hours_signal="boiler.hours",gas_signal="boiler.gas_day")]
    # Spatial arrangement is an installation-specific view, not part of the graph engine.
    m["views"].append(dict(id="topology",width=1240,height=740,expanded_height=900,
      sections=[dict(x=32,y=45,label="PRIMARY"),dict(x=455,y=45,label="CAST IRON"),dict(x=455,y=410,label="UNDERFLOOR")],
      dividers=[[430,60,430,708],[455,389,1205,389]],
      points={
       "boiler.supply":[160,311],"boiler.return":[160,433],"separator.primary_supply":[297,311],"separator.primary_return":[297,433],
       "separator.secondary_supply_ci":[348,311],"separator.secondary_return_ci":[348,433],"separator.secondary_supply_uf":[348,311],"separator.secondary_return_uf":[348,433],
       "dirtmag.in":[270,433],"dirtmag.out":[245,433],"strainer.in":[226,433],"strainer.out":[202,433],
       "radpump.in":[474,126],"radpump.out":[516,126],"radman.supply":[655,126],"radman.return":[655,300],
       "mixing.primary_supply":[473,486],"mixing.primary_return":[473,640],"mixing.mixed_supply":[555,486],"mixing.mixed_return":[555,640],"ufman.supply":[655,486],"ufman.return":[655,640],
       "boiler.heat_demand":[112,461],"boiler.outdoor_input":[82,285],
       "radman.feed_measurement":[600,126],"ufman.feed_measurement":[600,486],"radmeter.pipe_association":[580,126],"ufmeter.pipe_association":[580,486],
       "radmeter.rs485":[580,143],"ufmeter.rs485":[580,503],"rs485.bus_ci":[219,678],"rs485.bus_uf":[239,678],"weather.data":[82,240],
       "zvc.end_switch":[110,760],"zvc.expansion":[180,780],"zvcslave.expansion":[360,780]},
      routes={
       "separator.secondary_supply_ci>radpump.in":[[374,311],[374,126]],
       "radman.return>separator.secondary_return_ci":[[396,300],[396,433]],
       "separator.secondary_supply_uf>mixing.primary_supply":[[374,311],[374,486]],
       "mixing.primary_return>separator.secondary_return_uf":[[396,640],[396,433]]},
      nodes=[
       dict(asset_id="boiler",symbol="boiler",x=112,y=340,state="boiler.active",metric="boiler.modulation",label="Vitodens 100-W"),
       dict(asset_id="separator",symbol="separator",x=322,y=372,label="SEP4"),
       dict(asset_id="dirtmag",symbol="filter",x=257,y=434,label="DirtMag"),
       dict(asset_id="strainer",symbol="strainer",x=214,y=433,label="Strainer"),
       dict(asset_id="radpump",symbol="pump",x=495,y=126,label="ALPHA 15"),
       dict(asset_id="mixing",symbol="mixing",x=514,y=540,label="RMB-1"),
       dict(asset_id="radmeter",symbol="flow_meter",x=580,y=126,metric="rad.flow"),
       dict(asset_id="ufmeter",symbol="flow_meter",x=580,y=486,metric="uf.flow"),
       dict(asset_id="weather",symbol="sensor",x=82,y=230,metric="weather.outdoor",label="Outdoor",layer="measurement"),
       dict(asset_id="rs485",symbol="gateway",x=229,y=699,label="ESP32-S3",layer="measurement"),
       dict(asset_id="zvc",symbol="controller",x=110,y=780,label="ZVC 6-zone",layer="control"),
       dict(asset_id="zvcslave",symbol="controller",x=430,y=780,label="ZVC 4-zone",layer="control")],
      annotations=[
       dict(x=213,y=311,signal="boiler.supply",color="supply"),dict(x=183,y=433,signal="boiler.return",color="return"),
       dict(x=625,y=126,signal="rad.supply",color="supply"),dict(x=625,y=300,signal="rad.return",color="return"),
       dict(x=625,y=486,signal="uf.supply",color="supply"),dict(x=625,y=640,signal="uf.return",color="return")],
      manifolds=[
       dict(circuit_id="radiators",supply_y=126,return_y=300,x0=655,x1=1194,label="Direct circuit",emitter="radiator",controller="zvc"),
       dict(circuit_id="radiant",supply_y=486,return_y=640,x0=655,x1=1194,label="Mixed circuit",emitter="radiant",controller="zvcslave")]))
    m["source_panels"]=[
      dict(id="viessmann",label="Viessmann",icon="boiler",source_id="viessmann",status="oauth",fields=[
        dict(label="Protocol",value="OAuth 2.0 / PKCE"),dict(label="Poll interval",value="120 seconds"),
        dict(label="Last poll",value_from="last_ok",format="date"),dict(label="Polls stored",value_from="collector.polls",format="number"),
        dict(label="Collection",value_from="collection")],actions=["oauth","poll"]),
      dict(id="mqtt",label="ESPHome / MQTT",icon="gateway",source_id="mqtt",status="connection",fields=[
        dict(label="Transport",value="MQTT / ESPHome"),dict(label="Bridge",asset_id="rs485"),
        dict(label="Flow meter bus",value="Modbus RS485"),dict(label="Mapped signals",value_from="signal_count"),dict(label="Last contact",value_from="last_ok",format="date")]),
      dict(id="home_assistant",label="Home Assistant",icon="thermostat",source_id="home_assistant",status="connection",fields=[
        dict(label="Transport",value="REST / entity states"),dict(label="Mode",value="Read only"),dict(label="Mapped signals",value_from="signal_count"),dict(label="Last contact",value_from="last_ok",format="date")]),
      dict(id="thermostat",label="Thermostats",icon="thermostat",status="planned",fields=[
        dict(label="Provider",value="Not configured"),dict(label="Mode",value="Read only"),dict(label="Mapped zones",value_from="zone_count")]),
      dict(id="db",label="Storage",icon="database",status="storage",fields=[
        dict(label="Engine",value_from="engine"),dict(label="Observations",value_from="collector.samples",format="number"),dict(label="Collection",value_from="collection"),dict(label="Data policy",value="Measured / derived only")])]
    return m
