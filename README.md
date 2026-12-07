# Wind Turbine Teardown (Vestas V90-3.0 MW)

Interactive 3D teardown simulator and 60 fps film generator for a 1:1 scale **Vestas V90-3.0 MW** horizontal-axis wind turbine, built with the [`elvarofficial/teardown`](https://github.com/elvarofficial/teardown) skill.

## Highlights

- **True 1:1 scale geometry (`1 unit = 1 m`)**: Ø90 m 3-blade rotor (`43.85 m` blades), `80 m` hub height, `77 m` tapered steel tower, `9.5 × 3.7 × 3.8 m` nacelle, Ø2.45 m 151-tooth blade pitch slew bearings.
- **Physics-driven kinematics (`teardown/sims/wind-shared/aero.js`)**: Single wind-speed input (`0..25 m/s`) drives active pitch regulation (`0° → 24°`), constant `3.0 MW` rated output (`13.5..25 m/s`), and exact `104.812 : 1` 3-stage planetary + helical gearbox meshing (verified zero tooth penetration across 12 gear pairs).
- **Interactive 60 fps simulator (`wind-live`)**: Wind speed / explode / playback sliders, `solid / glass / section` cutaways, subsystem camera views, OrbitControls, integrated-GPU fast rendering path, and auto-tour handoff.
- **Synced procedural score (`teardown/sims/wind-shared/score.py`)**: Timeline-driven Python audio synthesis mastered to `-14 LUFS`.

## Quick Start

```bash
cd teardown
npm install
npx playwright install chromium   # or set CHROMIUM to local Chrome/Edge

cd ..
# Build single-file interactive simulator → teardown-out/dist/wind-live.html
node teardown/sims/build.mjs wind-live

# Build film page & render 60 fps 1080p video
node teardown/sims/build.mjs wind-film
node teardown/sims/capture.mjs wind-film --size 1600x900 --dpr 1.2 --out teardown-out/wind-silent.mp4
python teardown/run_sfx.py teardown/sims/wind-shared/score.py
ffmpeg -y -i teardown-out/wind-silent.mp4 -i teardown-out/wind-score.wav \
  -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -shortest -movflags +faststart teardown-out/wind.mp4

# Run physics & gear-mesh self-checks
node teardown/sims/wind-shared/check.mjs
```
