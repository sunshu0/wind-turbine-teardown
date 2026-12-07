"""Score for the V90-3.0 MW teardown film: a warm bed (Dmaj9 / Bm9 / Gmaj7 / A6, 96 bpm), the wind itself rising with
the script's wind speed, an air whoosh on every camera move, a click on every button press, a soft tick pattern that
follows the gearbox and then the generator, a riser into the explode, one impact when the machine bursts apart and a
chime when it settles, and a soft lock when it is back together.

    python run_sfx.py sims/wind-shared/score.py

Every time comes from wind-film/timeline.json; the wind curve mirrors windAt() in film.js.
"""

import os

from sfx.dsp import zeros
from sfx.score_kit import airy, bed, chords, env_fade, hz, motor, thud
from sfx.synth import SR, bandnoise, chime, click, impact, riser, whoosh

TIMELINE = "../wind-film/timeline.json"
OUT = os.path.join(os.environ.get("TEARDOWN_OUT", "teardown-out"), "wind-score.wav")
TARGET_LUFS = -14.0
SEED = 17
BPM = 96.0

CHORDS = chords("Dmaj9:D3 F#3 A3 C#4 E4/D2", "Bm9:B2 D3 F#3 A3 C#4/B1", "Gmaj7:G2 B2 D3 F#3 A3/G1", "A6:A2 C#3 E3 F#3 B3/A1")
MOTIF = [(0.5, hz("F#5")), (1.5, hz("E5")), (2.5, hz("A5"))]


def smoother(x):
    u = min(1.0, max(0.0, x))
    return u * u * u * (u * (u * 6 - 15) + 10)


def keyed(keys, t):
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * smoother((t - t0) / (t1 - t0))
    return keys[-1][1]


def wind_bed(dur, wind_at, level=1.0):
    """Moving air whose level and brightness follow the wind speed."""
    n = int(dur * SR)
    x = bandnoise(n, lambda k: 240 + 62 * wind_at(k / SR), q=0.55)
    out = []
    for k in range(n):
        w = wind_at(k / SR) / 18.5
        out.append(level * x[k] * 1.5 * (0.2 + 0.8 * w ** 1.7))
    return env_fade(out, 1.2, 1.6)


def score(mix, tl):
    dur = tl["duration"]
    beat = 60.0 / BPM
    t_x, t_hub, t_gb, t_gen, t_ex, t_re = tl["xray"], tl["pitch_hub"], tl["gearbox"], tl["generator"], tl["exploded"], tl["reassemble"]
    t_hit, t_settle = tl["impact"], tl["settle"]
    wind_at = lambda t: keyed([(0, 8.5), (t_x, 8.5), (t_x + 2, 12.5), (t_hub, 12.5), (t_hub + 2.2, 18.5), (dur, 18.5)], t)

    # the bed: warm keys and a soft pulse that comes in with the x-ray and leaves before the end
    left, right, low, drums = bed(dur, BPM, CHORDS, MOTIF, motif_voice="epiano", kicks=(0, 2.5), snares=(1, 3), hats=8, swing=0.1, drums_from=2, keys_vel=0.72, keys_lp=3400)
    mix.put_stereo(0, left, right, 0.13)
    mix.put(0, low, 0.12)
    mix.put(0, drums, 0.035)
    # the wind, all the way through
    mix.put(0, wind_bed(dur, wind_at), 0.05)

    # every camera move: an air whoosh, and a click where the operator presses the button
    for t, f0, f1 in ((t_x, 500, 1900), (t_hub, 700, 2200), (t_gb, 600, 1700), (t_gen, 900, 2400), (t_ex, 1500, 420), (t_re, 1800, 500)):
        mix.put(t - 0.25, whoosh(1.5, f0, f1, peak=0.5), 0.05)
        mix.put(t, click(2300, 0.03), 0.07)
    # the wind slider dragged up to 18.5 m/s, the pitch drives turning
    mix.put(t_hub + 0.5, airy(1.9, 380, 1700, 0.6), 0.035)
    mix.put(t_hub + 0.6, motor(1.6, 300, 2000, 21), 0.012)

    # the gearbox: a low knock on the beat (the carrier), ticks between (the mesh), a faster, higher tick once the
    # high-speed stage is in view
    t = t_gb + 0.8
    i = 0
    while t < t_gen - 0.2:
        if i % 4 == 0:
            mix.put(t, thud(74, 0.05, 0.26), 0.06)
        if i % 2 == 0:
            mix.put(t, click(1500, 0.02), 0.03)
        if t > t_gb + 2.6:
            mix.put(t + beat / 4, click(2700, 0.014), 0.02)
        t += beat / 4
        i += 1
    # the generator: a hum under a quicker tick
    mix.put(t_gen + 0.7, motor(t_ex - t_gen - 1.2, 98, 820, 7), 0.018)
    t = t_gen + 0.8
    while t < t_ex - 0.5:
        mix.put(t, click(1900, 0.016), 0.022)
        t += beat / 2

    # the explode: a riser that ends on the hit, one impact, a chime when the parts settle
    mix.put(t_hit - 2.2, riser(2.2, 240, 4200), 0.11)
    mix.put(t_hit, impact(1.5), 0.5)
    mix.put(t_ex + 0.4, airy(t_settle - t_ex - 0.4, 500, 2600, 0.7), 0.04)
    mix.put(t_settle, chime([hz("D5"), hz("F#5"), hz("A5"), hz("E6")], 2.4, 0.9), 0.13)
    # back together: the parts slide home and lock
    mix.put(t_re + 0.1, airy(1.7, 1900, 420, 0.7), 0.04)
    mix.put(t_re + 1.75, thud(88, 0.07, 0.4), 0.12)
    mix.put(t_re + 1.78, click(1700, 0.03), 0.06)
    mix.put(t_re + 1.9, chime([hz("D5"), hz("A5")], 1.6, 0.6), 0.07)


void = zeros
void(0)
