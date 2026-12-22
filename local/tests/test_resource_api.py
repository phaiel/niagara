import sys,json,pathlib,unittest,datetime as dt
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import resource_api as api
class Resources(unittest.TestCase):
    def setUp(self):self.model=json.loads((ROOT/"config/system.json").read_text())
    def test_resources(self):
        result,status=api.resources(self.model,["assets"],{"kind":"flow_meter"})
        self.assertEqual(status,200);self.assertEqual(len(result["items"]),2)
        result,status=api.resources(self.model,["signals","boiler.active"],{})
        self.assertEqual(result["data_type"],"boolean")
    def test_graph(self):
        result,status=api.graph(self.model,{"root":"boiler","kind":"supply","depth":"1"})
        self.assertEqual(status,200);self.assertEqual(len(result["connections"]),1)
    def test_intervals_reusable(self):
        profile=dict(id="pump",state_signal="pump.running",max_gap_seconds=100,short_seconds=600)
        at=dt.datetime(2026,12,21,tzinfo=dt.timezone.utc)
        rows=[dict(time=at+dt.timedelta(seconds=t),signal_id="pump.running",value_bool=v,quality="good") for t,v in [(0,False),(10,True),(20,True),(30,False)]]
        result=api.interval_query(rows,profile)
        self.assertEqual(result["summary"]["count"],1)
        self.assertEqual(result["cycles"][0]["duration_seconds"],20)
        self.assertEqual(result["cycles"][0]["completeness"],"observed")
if __name__=="__main__":unittest.main()
