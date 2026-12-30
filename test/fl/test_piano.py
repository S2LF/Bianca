"""Lance le vrai script du Piano roll (chemin en argument) dans un faux FL, deux fois. Affiche les notes obtenues en JSON."""
import json, sys, types


class Note:
    number, time, length, velocity = 60, 0, 0, 0.8


class Score:
    PPQ = 96

    def __init__(self):
        self.notes = []

    noteCount = property(lambda self: len(self.notes))

    def getNote(self, i):
        return self.notes[i]

    def addNote(self, n):
        assert isinstance(n.time, int) and isinstance(n.length, int) and n.length > 0 and 0 <= n.velocity <= 1
        self.notes.append(n)


score = Score()
sys.modules["flpianoroll"] = types.SimpleNamespace(score=score, Note=Note)
for _ in range(2):
    exec(compile(open(sys.argv[1], encoding="utf-8").read(), "Bianca.pyscript", "exec"), {})
print(json.dumps([[n.number, n.time, n.length, round(n.velocity, 2)] for n in score.notes]))
