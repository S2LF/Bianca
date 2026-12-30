"""Teste le script FL avec un faux FL Studio. Lance : python test/fl/test_device.py"""
import json, os, sys, types, unittest

SRC = os.path.join(os.path.dirname(__file__), "..", "..", "src", "main", "fl", "device_Bianca.py")


class FakeFL:
    def __init__(self, names):
        self.names, self.pattern, self.grid, self.hints, self.undo, self.selected, self.locked = names, 1, {}, [], 0, set(), set()
        self.on_change = None
        m = lambda name, **k: sys.modules.__setitem__(name, types.SimpleNamespace(**k))
        m("channels", channelCount=lambda g=False: len(names), getChannelName=lambda i, g=False: names[i], isChannelSelected=lambda i, g=False: i in self.selected,
          getGridBit=lambda i, s, g=False: self.grid.get((self.pattern, i, s), False), setGridBit=self.set)
        m("general", saveUndo=self.save)
        m("midi", UF_PR=2, widPianoRoll=3)
        m("patterns", patternNumber=lambda: self.pattern)
        self.windows, self.channel = [], 0
        m("ui", setHintMsg=self.hints.append, showWindow=self.windows.append)
        sys.modules["channels"].selectedChannel = lambda none=False, offset=0, g=False: self.channel

    def set(self, i, s, v, g=False):
        if i not in self.locked:
            self.grid[(self.pattern, i, s)] = bool(v)
        if self.on_change:
            self.on_change(0)  # FL previent le script de chaque changement

    def save(self, name, flags, update=True):
        self.undo += 1

    def row(self, i, pattern=None):
        return "".join("x" if self.grid.get((pattern or self.pattern, i, s)) else "." for s in range(16))


class Test(unittest.TestCase):
    def start(self, names):
        fl = FakeFL(names)
        dev = types.ModuleType("device_Bianca")
        exec(compile(open(SRC, encoding="utf-8").read(), "device_Bianca.py", "exec"), dev.__dict__)
        dev.OnInit()
        fl.on_change = dev.OnRefresh
        self.dev = dev
        return fl, dev

    def raw(self, data):
        event = types.SimpleNamespace(sysex=bytes(data), handled=False)
        self.dev.OnSysEx(event)
        return event.handled

    def send(self, rows):
        text = json.dumps({"name": "\u00c9t\u00e9", "bpm": 90, "rows": rows})
        return self.raw([0xF0, 0x7D, 0x42, 0x49] + [ord(c) for c in text] + [0xF7])

    KICK, HAT = "x.........x.....", "x.x.x.x.x.x.x.x."

    def test_remplit_les_canaux_par_defaut_de_fl(self):
        fl, dev = self.start(["808 Kick", "808 Clap", "808 HiHat", "808 Snare"])
        self.send({"Kick": self.KICK, "Charley": self.HAT})
        dev.OnRefresh(0)
        self.assertEqual([fl.row(i) for i in range(4)], [self.KICK, "." * 16, self.HAT, "." * 16])
        self.assertEqual(fl.undo, 1)
        dev.OnRefresh(0)
        self.assertEqual(fl.undo, 1, "un envoi ne sert qu'une fois")

    def test_attend_un_pattern_vide_sans_rien_ecraser(self):
        fl, dev = self.start(["808 Kick"])
        fl.grid[(1, 0, 5)] = True
        self.send({"Kick": self.KICK})
        dev.OnRefresh(0); dev.OnRefresh(0)
        self.assertEqual(fl.row(0), ".....x..........")
        self.assertEqual(sum("pattern vide" in h for h in fl.hints), 1, "un seul avertissement")
        fl.pattern = 2
        dev.OnRefresh(0)
        self.assertEqual((fl.row(0, 1), fl.row(0, 2)), (".....x..........", self.KICK))

    def test_ignore_les_messages_des_autres_appareils(self):
        fl, dev = self.start(["Kick"])
        self.assertFalse(self.raw([0xF0, 0x00, 0x20, 0x6B, 0x7F, 0xF7])); self.assertFalse(self.raw([]))
        self.assertTrue(self.raw([0xF0, 0x7D, 0x42, 0x49] + [ord(c) for c in '{"ping": true}'] + [0xF7]))
        self.assertIn("lien actif", fl.hints[-1]); self.assertEqual(fl.row(0), "." * 16)

    def test_lit_le_message_exact_de_l_app(self):
        if not os.environ.get("BIANCA_SYSEX"):
            self.skipTest("lance par npm test")
        fl, dev = self.start(["808 Kick", "808 Clap", "808 Open Hat"])
        self.assertTrue(self.raw(json.loads(os.environ["BIANCA_SYSEX"])))
        self.assertEqual([fl.row(0), fl.row(1), fl.row(2)], ["x...x...x...x...", "....x.......x...", "..x...x...x...x."])

    def test_charley_fermee_et_ouverte(self):
        fl, dev = self.start(["GM_Kick_017", "Open Hat 3", "Closed Hi-Hat", "HouseGen Clap 03"])
        self.send({"Charley": self.HAT, "Charley ouverte": self.KICK, "Clap": self.KICK})
        self.assertEqual([fl.row(1), fl.row(2), fl.row(3)], [self.KICK, self.HAT, self.KICK])

    def test_signale_les_canaux_absents_ou_refuses(self):
        fl, dev = self.start(["808 Kick", "808 Snare"])
        fl.locked = {1}
        self.send({"Kick": self.KICK, "Snare": self.HAT, "Conga": self.HAT})
        dev.OnRefresh(0)
        self.assertIn("Canal absent : Conga", fl.hints[-1]); self.assertIn("Refuse", fl.hints[-1]); self.assertEqual(fl.row(0), self.KICK)

    def test_canal_selectionne_prioritaire(self):
        fl, dev = self.start(["Kick A", "Kick B"])
        fl.selected = {1}
        self.send({"Kick": self.KICK})
        dev.OnRefresh(0)
        self.assertEqual([fl.row(0), fl.row(1)], ["." * 16, self.KICK])

    def test_ouvre_le_piano_roll_du_canal_choisi(self):
        fl, dev = self.start(["808 Kick", "FLEX"])
        ask = [0xF0, 0x7D, 0x42, 0x49] + [ord(c) for c in '{"piano": true, "bpm": 90}'] + [0xF7]
        fl.channel = 1
        self.raw(ask)
        self.assertEqual(fl.windows, [3]); self.assertIn("notes pretes pour FLEX", fl.hints[-1])
        fl.channel = -1
        self.raw(ask)
        self.assertEqual(fl.windows, [3]); self.assertIn("choisis d'abord un canal", fl.hints[-1])

    def test_message_abime_puis_correct(self):
        fl, dev = self.start(["Kick"])
        self.raw([0xF0, 0x7D, 0x42, 0x49, 0x7B, 0xF7])
        self.assertIn("illisible", fl.hints[-1])
        self.send({"Kick": self.KICK})
        self.assertEqual(fl.row(0), self.KICK)


if __name__ == "__main__":
    unittest.main()
