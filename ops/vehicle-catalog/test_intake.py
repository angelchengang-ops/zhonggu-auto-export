import unittest
from intake import config_lines, recognize, allowed_image, generate
from unittest.mock import patch


class Recognition(unittest.TestCase):
    link = "https://car.autohome.com.cn/config/spec/75137.html"

    def test_vehicle(self):
        def sample(url):
            self.assertEqual(url, self.link)
            return ('<title>【星愿 2026款 410km 自在版参数配置表】价格单_吉利银河_汽车之家</title>'
                    '<script>品牌：错误</script><img src="//car.autoimg.cn/vehicle.jpg">'
                    '<img src="https://car.autoimg.cn/vehicle.jpg"><img src="https://example.org/vehicle.jpg">')
        v = recognize(self.link+"?x=1", loader=sample)
        self.assertEqual(v["facts"],dict(year="2026", brand="吉利银河", model="星愿",trim="410km 自在版"))
        self.assertEqual(len(v["photos"]),1)
        self.assertNotIn("price",v)
        self.assertTrue(recognize(self.link, loader=lambda _: "<title>安全验证</title>")["blocked"])

    def test_single_trim(self):
        values = [{"specid": 75137, "value": "410"}, {"specid": 99999, "value": "555"}]
        import json
        data = {"result":{"paramtypeitems":[{"paramitems":[{"name":"CLTC纯电续航里程(km)","valueitems":values}]}]}}
        script = "var config = " + json.dumps(data) + ";"
        self.assertEqual(config_lines(script,"75137"), ["CLTC纯电续航里程(km)：410"])
        doc = "<title>星愿 2026款 410km 自在版</title><script>" + script + "</script>"
        self.assertEqual(recognize(self.link,loader=lambda _:doc)["facts"]["range"], "410 km")
        self.assertEqual(config_lines("var config = alert(1)", "75137"), [])

    def test_scope(self):
        for url in ("http://example.org", "https://www.autohome.com.cn.other.com/spec/123/",
                    "https://www.autohome.com.cn@localhost/spec/73960/"):
            self.assertRaises(ValueError,recognize,url)
        self.assertFalse(allowed_image("https://example.org/item.webp"))
        self.assertFalse(allowed_image("https://car.autoimg.cn/../file.jpg"))
        r=recognize(self.link,"星愿 2026款 410km 自在版\n品牌：吉利银河\n能源类型：纯电动\n指导价：不作为报价")
        self.assertTrue(r["manual"])
        self.assertEqual(r["facts"]["energy"],"纯电动")
        self.assertEqual(r["facts"]["brand"],"吉利银河")
        with patch("intake.Path.is_file",return_value=False):
            self.assertFalse(generate(r["facts"])["enabled"])


if __name__ == "__main__":
    unittest.main()
