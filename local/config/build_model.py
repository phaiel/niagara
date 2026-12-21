"""Regenerate the deliberately provisional Niagara test model. Do not run over an edited model."""
import json, pathlib
m={"assets":[],"ports":[],"connections":[],"rooms":[],"zones":[],"signals":[],"sources":[
{"id":"viessmann","label":"Viessmann IoT API","kind":"oauth2"},
{"id":"mqtt","label":"ESPHome / MQTT","kind":"mqtt"},
{"id":"derived","label":"Derived hydronic measurements","kind":"derived"},
{"id":"home_assistant","label":"Home Assistant","kind":"home_assistant"}]}
bindings={}
def asset(id,name,kind,x,y,description="",provisional=True,**meta):
 m["assets"].append(dict(id=id,name=name,kind=kind,provisional=provisional,meta=dict(x=x,y=y,description=description,**meta)))
def port(a,p,medium,direction):
 id=a+"."+p
 if not any(x["id"]==id for x in m["ports"]):m["ports"].append(dict(id=id,asset_id=a,name=p.replace("_"," ").title(),medium=medium,direction=direction))
 return id
def link(a,p,b,q,kind,prov=True):
 medium="water" if kind in ("supply","return") else "control" if kind=="control" else "telemetry"
 p=port(a,p,medium,"out");q=port(b,q,medium,"in")
 m["connections"].append(dict(id=f"{p}>{q}",from_port=p,to_port=q,kind=kind,provisional=prov,meta={}))
def sig(id,label,asset_id,unit="",typ="number",source="mqtt",zone=None,expected=60,**meta):
 binding={}
 if source=="mqtt":
  topic="niagara/"+id.replace(".","/")
  binding={"topic":topic,"encoding":"scalar"};bindings[topic]={"signal_id":id}
 m["signals"].append(dict(id=id,label=label,asset_id=asset_id,zone_id=zone,data_type=typ,unit=unit,
  expected_seconds=expected,source_id=source,binding=binding,meta=meta))
asset("boiler","Vitodens 100-W","boiler",40,206,"Viessmann B1HE-120; 11–113 MBH rated output.",False,model="B1HE-120")
asset("separator","Caleffi SEP4","separator",230,206,"Hydraulic separation; verify as-built ports.",False,model="SEP4 1 inch")
asset("dirtmag","Discal DirtMag","filter",40,328,"Magnetic dirt/air separation. Position provisional.",False,model="Caleffi")
asset("strainer","Y-strainer","filter",230,328,"20 mesh; position provisional.",False,model="20 mesh")
asset("radpump","Grundfos ALPHA 15","pump",420,78,"Secondary circulation — manifold assignment provisional.",False)
asset("mixing","Taco RMB-1","mixing",420,310,"Radiant mixing and circulator; confirm return and injection ports.",False)
asset("radman","Cast iron manifold","manifold",610,78,"Eight cast-iron radiators on six provisional zones.",False)
asset("ufman","Underfloor manifold","manifold",610,310,"Two radiant areas: Warmboard and mortar bed.",False)
asset("zvc","Taco ZVC 6-zone","controller",230,535,"Zone-controller primary; channels provisional.",False)
asset("zvcslave","Taco ZVC 4-zone","controller",420,535,"Expansion/secondary zone controller.",False)
asset("radmeter","CI ultrasonic meter","flow_meter",610,166,"TM1 clamp-on ultrasonic flow meter; Modbus RTU over RS485; pipe range and registers to verify.",False,model="Ultrasonic TM1",protocol="Modbus RTU / RS485")
asset("ufmeter","Radiant ultrasonic meter","flow_meter",610,398,"TM1 clamp-on ultrasonic flow meter; Modbus RTU over RS485; pipe range and registers to verify.",False,model="Ultrasonic TM1",protocol="Modbus RTU / RS485")
asset("rs485","Waveshare ESP32-S3","gateway",610,535,"Industrial ESP32-S3-RS485-CAN; read-only Modbus RTU to MQTT. Confirm meter register map.",False,protocol="RS485 / MQTT",model="ESP32-S3-RS485-CAN")
asset("weather","Outdoor sensor","sensor",40,78,"Viessmann outdoor temperature.",False)
link("boiler","supply","separator","primary_supply","supply")
link("separator","primary_return","dirtmag","in","return")
link("dirtmag","out","strainer","in","return")
link("strainer","out","boiler","return","return")
link("separator","secondary_supply_ci","radpump","in","supply")
link("radpump","out","radman","supply","supply")
link("radman","return","separator","secondary_return_ci","return")
link("separator","secondary_supply_uf","mixing","primary_supply","supply")
link("mixing","mixed_supply","ufman","supply","supply")
link("ufman","return","mixing","mixed_return","return")
link("mixing","primary_return","separator","secondary_return_uf","return")
link("radman","feed_measurement","radmeter","pipe_association","measurement")
link("ufman","feed_measurement","ufmeter","pipe_association","measurement")
link("radmeter","rs485","rs485","bus_ci","measurement")
link("ufmeter","rs485","rs485","bus_uf","measurement")
link("weather","data","boiler","outdoor_input","measurement",False)
link("zvc","end_switch","boiler","heat_demand","control")
link("zvcslave","expansion","zvc","expansion","control")
zones=[("living","Living room","First floor","radman",3),("dining","Dining room","First floor","radman",1),
 ("bed1","Bedroom A","Second floor","radman",1),("bed2","Bedroom B","Second floor","radman",1),
 ("bed3","Bedroom C","Second floor","radman",1),("other_ci","Other radiator room","Unassigned","radman",1),
 ("warmboard","Warmboard area","First floor","ufman",1),("bath","Mortar-bed bathroom","Unassigned","ufman",1)]
for i,(z,name,floor,man,n) in enumerate(zones):
    y=20+i*79
    room="room_"+z;therm="therm_"+z;valve="valve_"+z;emit="emit_"+z
    m["rooms"].append(dict(id=room,name=name,floor=floor,meta={},provisional=True))
    asset(therm,name+" thermostat","thermostat",995,y,"Provisional room assignment; Nest/Ecobee/web integration to confirm.",True)
    asset(valve,name+" valve","valve",810,y,"Zone actuator with end-switch indication.",True)
    asset(emit,name+" emitters","emitter",810,y+31,str(n)+(" cast-iron radiator(s)" if man=="radman" else " radiant area"),True,count=n,manifold=man)
    m["zones"].append(dict(id=z,name=name,room_id=room,manifold_id=man,thermostat_id=therm,valve_id=valve,meta=dict(emitter_id=emit,emitter_count=n),provisional=True))
    link(man,"supply_"+z,valve,"in","supply");link(valve,"out",emit,"in","supply")
    link(emit,"out",man,"return_"+z,"return");link(therm,"demand", "zvc" if i<6 else "zvcslave","call_"+z,"control")
    link("zvc" if i<6 else "zvcslave","actuator_"+z,valve,"actuator","control")
    link(valve,"end_switch","zvc" if i<6 else "zvcslave","proof_"+z,"control")
    sig(z+".temperature","Room temperature",therm,"°F",zone=z,expected=180)
    sig(z+".setpoint","Thermostat setpoint",therm,"°F",zone=z,expected=180)
    sig(z+".call","Thermostat heat call",therm,"","boolean",zone=z,expected=120)
    sig(z+".end_switch","Valve end switch",valve,"","boolean",zone=z,expected=120)
for key,label,assetid,unit,typ,prop in [
 ("boiler.active","Burner firing","boiler","","boolean","heating.burners.0|active"),
 ("boiler.modulation","Burner modulation","boiler","%","number","heating.burners.0.modulation|value"),
 ("boiler.hours","Burner operating hours","boiler","h","number","heating.burners.0.statistics|hours"),
 ("boiler.starts","Burner starts","boiler","starts","number","heating.burners.0.statistics|starts"),
 ("boiler.api_supply","API common supply temperature","boiler","°F","number","heating.boiler.sensors.temperature.commonSupply|value"),
 ("weather.outdoor","Outdoor temperature","weather","°F","number","heating.sensors.temperature.outside|value"),
 ("boiler.gas_day","Heating gas today","boiler","m³","number","heating.gas.consumption.summary.heating|currentDay"),
 ("boiler.gas_year","Heating gas year","boiler","m³","number","heating.gas.consumption.summary.heating|currentYear")]:
    sig(key,label,assetid,unit,typ,"viessmann",expected=240,feature=prop)
for group,assetid in [("boiler","boiler"),("rad","radman"),("uf","ufman")]:
    for kind,label,unit in [("supply","Supply temperature","°F"),("return","Return temperature","°F"),("flow","Flow","gpm")]:
        sig(group+"."+kind,label,({"rad":"radmeter","uf":"ufmeter"}.get(group,assetid) if kind=="flow" else assetid),unit,expected=60,optional=(group=="boiler" and kind=="flow"))
    sig(group+".delta","Supply − return",assetid,"°F",source="derived",expected=90)
    sig(group+".btu","Delivered heat rate",assetid,"BTU/h",source="derived",expected=90)
sig("system.btu","Total secondary heat rate",None,"BTU/h",source="derived",expected=90)
from profiles import configure
configure(m)
path=pathlib.Path(__file__).parent
(path/"system.json").write_text(json.dumps(m,indent=2))
(path/"mqtt-bindings.json").write_text(json.dumps(bindings,indent=2))
