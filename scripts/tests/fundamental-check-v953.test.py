import datetime as dt
import importlib.util
import pathlib
import unittest

f=pathlib.Path(__file__).resolve().parent.parent/'build-fundamental-check-v953.py'
spec=importlib.util.spec_from_file_location('fundamental',f)
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class TestFundamentals(unittest.TestCase):
    def test_growth_uses_three_month_totals(self):
        self.assertEqual(m.revenue_3m((400,300),(280,200)),20)
        self.assertEqual(m.revenue_3m((50,40),(280,210),(330,270)),0)
        self.assertIsNone(m.revenue_3m((400,200),(280,200)))
        self.assertIsNone(m.revenue_3m((200,300),(280,200)))

    def test_ytd_vs_single(self):
        self.assertEqual(m.quarter_fields((500,100),3,None,(400,60)),('YTD',20,5))
        self.assertEqual(m.quarter_fields((500,100),3,(350,85),(400,60),(300,40)),('SINGLE',10,-10))
        self.assertEqual(m.quarter_fields((500,100),3,(350,85),(400,60)),('SINGLE',10,None))

    def test_future_stamp_and_duplicate_guard(self):
        row={'公司代號':'2330','出表日期':'115/12/14','資料年月':'115/11',
             '累計營業收入-當月累計營收':'1,000','累計營業收入-去年累計營收':'800'}
        self.assertEqual(m.revenue_rows([row],dt.date(2026,12,13),(2026,11)),{})
        self.assertEqual(m.revenue_rows([row,row],dt.date(2026,12,14),(2026,11)),{})
        self.assertEqual(m.revenue_rows([row],dt.date(2026,12,14),(2026,11)),{'2330':(1000,800)})
        self.assertEqual(m.revenue_rows([row],dt.date(2026,12,14),(2026,10)),{})

if __name__=='__main__': unittest.main()
