# Builds one mono WAV "sprite" of all chosen CC0 clips + a JSON offset table.
# Each clip: leading silence trimmed, peak-normalised to -1 dBFS, short fade-out.
import subprocess, numpy as np, glob, json, wave, sys, os
SR = 32000
X = 'x/'
def find(pat):
    m = sorted(glob.glob(X + '**/' + pat, recursive=True))
    if not m: sys.exit('missing ' + pat)
    return m[0]
CLIPS = {
  # UI
  'ui_click': 'click_002.ogg', 'ui_tab': 'switch_002.ogg', 'ui_select': 'select_001.ogg', 'ui_deny': 'error_004.ogg',
  'ui_drop': 'drop_002.ogg', 'ui_glass': 'glass_002.ogg', 'ui_confirm': 'confirmation_002.ogg', 'ui_back': 'back_001.ogg',
  # jingles / stingers
  'j_win': 'jingles_STEEL02.ogg', 'j_win2': 'jingles_PIZZA02.ogg', 'j_lose': 'jingles_STEEL14.ogg', 'j_draw': 'jingles_STEEL03.ogg',
  'j_double': 'jingles_HIT11.ogg', 'j_overtime': 'jingles_HIT15.ogg', 'j_pick': 'jingles_PIZZA15.ogg', 'j_offer': 'jingles_NES12.ogg',
  'j_crown': 'jingles_HIT13.ogg',
  # impacts & combat
  'punch_h1': 'impact_punch_heavy_000*', 'punch_h2': 'impact_punch_heavy_003*', 'punch_m1': 'impact_punch_medium_001*', 'punch_m2': 'impact_punch_medium_003*',
  'metal_hit1': 'impactMetal_001.ogg', 'metal_hit2': 'impactMetal_003.ogg', 'metal_fall': 'bfh1_metal_falling_01.ogg', 'metal_pot': 'metalPot1.ogg',
  'metal_click': 'metalClick.ogg', 'rock_break': 'bfh1_rock_breaking_01.ogg', 'wood_break': 'bfh1_wood_breaking_01.ogg', 'break1': 'Break_01_s01.wav',
  'slice': 'knife_slice2*', 'slice2': 'knifeSlice.ogg', 'cloth': 'cloth2.ogg', 'chop': 'chop.ogg',
  'laser_s': 'laserSmall_001.ogg', 'laser_r': 'laserRetro_002.ogg', 'laser_l': 'laserLarge_000.ogg', 'shoot': 'Shoot_01_s01.wav', 'heavyshot': 'HeavyShot_01_s01.wav',
  'zap': 'ElectroZap_s01.wav', 'elec_short': 'Retro Electric Short 03_s05.wav', 'emp': 'EMP_01_s01.wav', 'glitch': 'glitch_002.ogg',
  'computer': 'computerNoise_001.ogg', 'forcefield': 'forceField_001.ogg', 'thruster': 'thrusterFire_001.ogg', 'door_mech': 'doorClose_000.ogg',
  'slime': 'slime_000.ogg', 'slime2': 'slime_001.ogg', 'splash': 'Water Spell Impact 1_s06.wav',
  'boom_crunch': 'explosion_crunch_002*', 'boom_crunch_big': 'explosion_crunch_004*', 'boom_low': 'low_frequency_explosion_001*', 'blast': 'BlastImpact_01_s01.wav',
  'boom_small': 'explosionCrunch_000.ogg', 'firework': 'bang_03.ogg', 'cannon': 'cannon_02.ogg',
  'ice': 'Ice Spell Impact 1_s06.wav', 'ice2': 'Ice Spell Impact 3_s06.wav', 'portal': 'Retro Charge StereoUP 01_s05.wav', 'charge': 'Retro Charge 07_s05.wav',
  'wind': 'Wind Spell Impact 2_s07.wav', 'earth': 'Earth Spell Impact 1_s07.wav', 'footstep': 'footstep03.ogg',
}
def load(f):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()
MAXLEN = {'computer': 0.7, 'thruster': 0.9, 'slime2': 0.8, 'wind': 1.1, 'earth': 1.1, 'ice': 1.3, 'ice2': 1.2, 'portal': 1.2, 'charge': 1.0, 'metal_pot': 0.8, 'emp': 0.8, 'splash': 1.0}
out = [np.zeros(int(SR * 0.1), np.float32)]; meta = {}; pos = int(SR * 0.1); gap = np.zeros(int(SR * 0.09), np.float32)
for key, pat in CLIPS.items():
    f = find(pat if '*' in pat or '.' in pat else pat)
    x = load(f)
    th = np.abs(x).max() * 0.02
    i0 = max(0, int(np.argmax(np.abs(x) > th)) - int(SR * 0.002))
    nz = np.where(np.abs(x) > th * 0.5)[0]; i1 = min(len(x), nz[-1] + int(SR * 0.05)) if len(nz) else len(x)
    x = x[i0:i1]
    x = x[: int(SR * MAXLEN.get(key, 2.0))]
    x = x / (np.abs(x).max() + 1e-9) * 0.89
    fade = min(len(x), int(SR * 0.03)); x[-fade:] *= np.linspace(1, 0, fade)
    rms = float(np.sqrt((x ** 2).mean()))
    meta[key] = {'o': round(pos / SR, 4), 'd': round(len(x) / SR, 4), 'rms': round(20 * np.log10(rms + 1e-9), 1), 'src': os.path.relpath(f, X)}
    out += [x, gap]; pos += len(x) + len(gap)
y = np.concatenate(out)
pcm = (np.clip(y, -1, 1) * 32767).astype('<i2')
os.makedirs('build', exist_ok=True)
with wave.open('build/sfx.wav', 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', 'build/sfx.wav', '-c:a', 'libmp3lame', '-b:a', '112k', 'build/sfx.mp3'], check=True)
print('mp3', os.path.getsize('build/sfx.mp3') // 1024, 'KB')
json.dump(meta, open('build/sfx.json', 'w'), indent=1)
print(len(meta), 'clips', round(len(y) / SR, 1), 's', os.path.getsize('build/sfx.wav') // 1024, 'KB')
for k, v in meta.items(): print(f"{k:16s} {v['d']:5.2f}s rms{v['rms']:6.1f}  {v['src']}")
