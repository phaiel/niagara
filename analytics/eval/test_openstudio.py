import time, openstudio, pathlib, shutil

t = time.time()
m = openstudio.model.exampleModel()
p = pathlib.Path("/tmp/os_example")
p.mkdir(exist_ok=True)
m.save(str(p / "example.osm"), True)
ft = openstudio.energyplus.ForwardTranslator()
ws = ft.translateModel(m)
ws.save(openstudio.toPath(str(p / "example.idf")), True)
print("openstudio", openstudio.openStudioLongVersion(), "idf objects", len(ws.objects()), f"{time.time() - t:.1f}s")
print("energyplus on PATH:", shutil.which("energyplus"), "| openstudio CLI:", shutil.which("openstudio"))

# gbXML import path: export the example model to gbXML, read it back, list exterior walls by azimuth.
ok = openstudio.gbxml.GbXMLForwardTranslator().modelToGbXML(m, openstudio.toPath(str(p / "example.xml")))
m2 = openstudio.gbxml.GbXMLReverseTranslator().loadModel(openstudio.toPath(str(p / "example.xml"))).get()
ext = [s for s in m2.getSurfaces() if s.outsideBoundaryCondition() == "Outdoors" and s.surfaceType() == "Wall"]
print(
    f"gbXML round trip ok={ok}: {len(m2.getSpaces())} spaces, {len(ext)} exterior walls, azimuths {sorted({round(openstudio.radToDeg(s.azimuth())) for s in ext})}"
)
