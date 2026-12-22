import pathlib,sys,unittest,json,datetime as dt,contextlib
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
import api as api
import home_assistant as ha
MODEL=json.loads((ROOT/"config/system.json").read_text())
@contextlib.contextmanager
def connection():yield None
def model(_):return MODEL
class ContractTests(unittest.TestCase):
    def test_cursor(self):
        a,status,h=api.route("/api/assets","per_page=2",connection,model)
        self.assertEqual(status,200);self.assertEqual(len(a),2)
        b,_,_=api.route("/api/assets","per_page=2&after_cursor="+h["X-After-Cursor"],connection,model)
        self.assertLess(b[0]["id"],a[-1]["id"])
        with self.assertRaises(api.APIError):api.route("/api/assets","per_page=101",connection,model)
    def test_nesting(self):
        a,_,_=api.route("/api/assets/boiler","",connection,model)
        self.assertTrue(a["ports"]);self.assertTrue(a["signals"])
        children,_,_=api.route("/api/assets/boiler/ports","",connection,model)
        self.assertEqual(a["ports"],children)
        z,_,_=api.route("/api/zones/living","",connection,model)
        self.assertEqual(z["room"]["id"],"room_living");self.assertNotIn("zones",z["room"])
        bare,_,_=api.route("/api/assets/boiler","include=none",connection,model)
        self.assertNotIn("ports",bare)
        with self.assertRaises(api.APIError):api.route("/api/assets/boiler","include=unknown",connection,model)
    def test_range(self):
        a,_,_=api.route("/api/signals","expected_seconds[gte]=120&expected_seconds[lte]=180",connection,model)
        self.assertTrue(a);self.assertTrue(all(120<=x["expected_seconds"]<=180 for x in a))
        a,_,_=api.route("/api/signals","expected_seconds[gte]=180&expected_seconds[lte]=120",connection,model)
        self.assertEqual(a,[])
    def test_relative(self):
        anchor=dt.datetime(2026,3,31,tzinfo=dt.timezone.utc)
        conds=api.ranges("observations",{"observed_at[in_the_last][amount]":"1","observed_at[in_the_last][unit]":"months"},anchor)
        self.assertEqual(conds[0][2].day,28)
    def test_simulation(self):
        body=dict(from_port_id="boiler.supply",to_port_id="separator.primary_supply",kind="supply")
        before=json.dumps(MODEL)
        a,_,_=api.route("/api/connections","simulate=true",connection,model,body,"POST")
        self.assertTrue(a["simulated"]);self.assertEqual(before,json.dumps(MODEL))
        with self.assertRaises(api.APIError):api.simulate(MODEL,dict(body,kind="control"))
    def test_ha(self):
        spec=dict(data_type="number",unit="°F",binding=dict(attribute="current_temperature",unit="°C"))
        entity=dict(state="heat",attributes=dict(current_temperature=20,hvac_action="idle"))
        self.assertEqual(ha.normalize(entity,spec),68)
        call=dict(data_type="boolean",binding=dict(attribute="hvac_action",value_map=dict(heating=True,idle=False,off=False)))
        self.assertIs(ha.normalize(entity,call),False)
        self.assertIsNone(ha.normalize(dict(entity,state="unavailable"),call))
        self.assertIsNone(ha.normalize(entity,dict(spec,binding=dict(attribute="current_temperature"))))
if __name__=="__main__":unittest.main()
