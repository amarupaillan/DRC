"""Lee la netlist XML nativa de KiCad sin dependencias externas."""
import json
import sys
import xml.etree.ElementTree as ET

root = ET.parse(sys.argv[1]).getroot()
components = root.find("components")
nets = root.find("nets")
if root.tag != "export" or components is None or nets is None:
    raise ValueError("Netlist KiCad incompleta")
bom = {}
pins = {}
for component in components.findall("comp"):
    ref = component.attrib["ref"]
    if ref in bom:
        raise ValueError("Referencia duplicada: " + ref)
    flags = {p.get("name") for p in component.findall("property")}
    bom[ref] = {"valor": component.findtext("value"), "huella": component.findtext("footprint"),
                "dnp": "dnp" in flags, "excluir_bom": "exclude_from_bom" in flags}
for net in nets.findall("net"):
    for node in net.findall("node"):
        pin = node.attrib["ref"] + "." + node.attrib["pin"]
        if pin in pins:
            raise ValueError("Pin duplicado: " + pin)
        pins[pin] = net.attrib["name"]
print(json.dumps({"componentes": bom, "pines": pins}))
