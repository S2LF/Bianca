# name=Bianca
# Installe par l'app Bianca. Remplit le pattern en cours avec la batterie envoyee depuis Bianca.
#
# Bianca envoie la batterie par MIDI (SysEx), sur un port virtuel. FL reveille toujours un
# script pour un message MIDI, alors que FL 2026 n'appelle plus OnIdle et peut refuser la
# lecture de fichiers.
#
# Regles de prudence :
# - on n'ecrit que dans un pattern ou les canaux vises sont vides, sinon on attend ;
# - on n'appelle jamais patterns.findFirstNextEmptyPat, qui peut figer FL Studio 2026 ;
# - une erreur ici ne doit jamais gener FL.

import json

import channels
import general
import midi
import patterns
import ui

HEADER = [0xF0, 0x7D, 0x42, 0x49]  # 7D : usage prive, puis "BI"
STEPS = 16

# Pour chaque son : mots cherches dans le nom du canal, puis mots qui l'excluent.
SOUNDS = {
    "Kick": (["kick", "grosse caisse", "bass drum"], []),
    "Snare": (["snare", "caisse claire"], []),
    "Clap": (["clap"], []),
    "Charley": (["hihat", "hi hat", "hat", "charley"], ["open", "ouvert", "ohh", "pedal"]),
    "Charley ouverte": (["open hat", "hat open", "open hihat", "open hi hat", "hihat open", "hi hat open", "ohh", "charley ouvert"], []),
    "Conga": (["conga", "bongo"], []),
}

pending = None   # envoi en attente d'un pattern vide
warned = None    # pattern pour lequel on a deja prevenu
busy = False


def say(text):
    print("Bianca : " + text)
    ui.setHintMsg("Bianca : " + text)


def decode(sysex):
    """Renvoie le contenu d'un message de Bianca, ou None si le message n'est pas pour nous."""
    data = list(sysex or [])
    if data[:4] != HEADER or data[-1] != 0xF7:
        return None
    return json.loads("".join(chr(x) for x in data[4:-1]))


def find_channel(sound):
    words, but = SOUNDS.get(sound, ([], []))
    found = []
    for i in range(channels.channelCount(True)):
        name = channels.getChannelName(i, True).lower().replace("-", " ").replace("_", " ")
        if any(w in name for w in words) and not any(w in name for w in but):
            found.append(i)
    for i in found:
        if channels.isChannelSelected(i, True):
            return i
    return found[0] if found else None


def row(channel):
    return [bool(channels.getGridBit(channel, s, True)) for s in range(STEPS)]


def fill(data):
    """Renvoie True quand l'envoi est traite, False s'il faut un pattern vide."""
    global warned
    targets, missing = [], []
    for sound, steps in data["rows"].items():
        channel = find_channel(sound)
        if channel is None:
            missing.append(sound)
        else:
            targets.append((sound, channel, [x == "x" for x in steps[:STEPS]]))
    if not targets:
        say("aucun canal trouve pour " + ", ".join(missing) + ". Renomme tes canaux ou ajoute-les, puis renvoie.")
        return True
    number = patterns.patternNumber()
    if any(any(row(c)) for _, c, _ in targets):
        if warned != number:
            warned = number
            say("ce pattern contient deja de la batterie. Choisis ou cree un pattern vide, puis renvoie.")
        return False
    general.saveUndo("Bianca : batterie", midi.UF_PR)
    refused = []
    for sound, channel, steps in targets:
        for s, on in enumerate(steps):
            if on:
                channels.setGridBit(channel, s, True, True)
        if row(channel) != steps:
            refused.append(sound)
    text = "pattern " + str(number) + " rempli (" + ", ".join(s for s, _, _ in targets if s not in refused) + "), prevu a " + str(data.get("bpm", "?")) + " BPM."
    if missing:
        text += " Canal absent : " + ", ".join(missing) + "."
    if refused:
        text += " Refuse, sans doute deja des notes au Piano roll : " + ", ".join(refused) + "."
    say(text)
    return True


def open_piano(data):
    """Les notes sont deja dans le script Bianca du Piano roll : FL ne laisse que lui les ecrire."""
    i = channels.selectedChannel(True)
    if i < 0:
        say("choisis d'abord un canal, puis renvoie.")
        return
    ui.showWindow(midi.widPianoRoll)
    say("notes pretes pour " + channels.getChannelName(i) + ", prevues a " + str(data.get("bpm", "?")) + " BPM. Fais Ctrl+Alt+Y dans le Piano roll.")


def attempt():
    global pending, busy
    if busy or not pending:  # remplir le pattern rappelle OnRefresh
        return
    busy = True
    try:
        if fill(pending):
            pending = None
    except Exception as e:
        pending = None
        say("erreur " + repr(e))
    finally:
        busy = False


def OnInit():
    say("script charge, en attente d'un envoi.")


def OnSysEx(event):
    global pending, warned
    try:
        data = decode(event.sysex)
    except Exception as e:
        say("message illisible " + repr(e))
        return
    if data is None:
        return
    event.handled = True
    if data.get("ping"):
        say("lien actif, tout est pret.")
        return
    if data.get("piano"):
        try:
            open_piano(data)
        except Exception as e:
            say("erreur " + repr(e))
        return
    pending, warned = data, None
    attempt()


# Si le pattern n'etait pas vide, on reessaie des que quelque chose change dans FL.
def OnRefresh(flags):
    attempt()
