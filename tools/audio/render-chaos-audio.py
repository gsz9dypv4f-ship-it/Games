#!/usr/bin/env python3
"""Chaos Clash original audio. Python/NumPy/SciPy and FFmpeg/libmp3lame only.
No source samples: all oscillators, seeded noise, rhythms and melodies below.
Run: python tools/audio/render-chaos-audio.py <checkout-root>
"""
from pathlib import Path
import hashlib,json,math,re,subprocess,sys,tempfile,wave
import numpy as np
from scipy.signal import sosfilt,butter

ROOT=Path(sys.argv[1] if len(sys.argv)>1 else '.')
OUT=ROOT/'apps/chaos-clash/public/audio'
OUT.mkdir(parents=True,exist_ok=True)
SR=32000
def rng(name):return np.random.default_rng(int.from_bytes(hashlib.sha256(name.encode()).digest()[:8],'little'))
def time(sec):return np.arange(round(sec*SR))/SR
def zeros(sec):return np.zeros(round(sec*SR))
def env(t,attack=.009,rel=.15):
    return (1-np.exp(-t/max(attack,1/SR)))*np.exp(-t/rel)
def phase(t,a,b=None):
    if b is None:return 2*np.pi*a*t
    k=np.log(max(20,b)/a)/(t[-1]+1/SR)
    return 2*np.pi*a*t if abs(k)<1e-8 else 2*np.pi*a*np.expm1(k*t)/k
def osc(t,f,g=None,flavor='glass'):
    x=phase(t,f,g)
    if flavor=='wood':return np.sin(x)+.27*np.sin(x*2.01)+.09*np.sin(x*3.03)
    if flavor=='metal':return .7*np.sin(x)+.32*np.sin(x*2.43)+.22*np.sin(x*3.77)+.13*np.sin(x*5.15)
    if flavor=='rubber':return np.sin(x+.55*np.sin(x*.51))+.16*np.sin(x*1.97)
    if flavor=='buzz':return np.tanh(1.85*np.sin(x+.72*np.sin(x*1.55)))+.17*np.sin(x*2.01)
    if flavor=='choir':return .68*np.sin(x)+.23*np.sin(x*2.002)+.12*np.sin(x*2.997)+.14*np.sin(x+1.9*np.sin(t*4*2*np.pi))
    if flavor=='brass':return .67*np.sin(x)+.24*np.sin(x*2)+.16*np.sin(x*3)+.065*np.sin(x*4)+.04*np.sin(x*5)
    if flavor=='water':return np.sin(x+.78*np.sin(x*1.407))+.18*np.sin(x*.507)
    return .82*np.sin(x)+.2*np.sin(x*2.706)+.1*np.sin(x*4.287)
def noise(t,r,lo,hi):
    return sosfilt(butter(2,[max(25,lo),min(14700,hi)],'bandpass',fs=SR,output='sos'),r.standard_normal(len(t)))
def add(dst,src,sec,gain=1,loop=False):
    at=round(sec*SR)
    if loop:np.add.at(dst,(at+np.arange(len(src)))%len(dst),src*gain)
    else:
        n=max(0,min(len(dst)-at,len(src)))
        if n:dst[at:at+n]+=src[:n]*gain
def pow_db(x):return 20*np.log10(max(1e-9,np.sqrt(np.mean(x*x))))
def mastered(x,rms,peak):
    y=sosfilt(butter(2,45,'highpass',fs=SR,output='sos'),x)
    y=y*10**((rms-pow_db(y))/20)
    limit=10**(peak/20)
    if np.max(np.abs(y))>limit:y=np.tanh(y/limit)*limit
    return y
def soft_ends(y,ms=.018):
    fade=np.linspace(0,1,min(round(ms*SR),len(y)//2))
    y[:len(fade)]*=fade
    y[-len(fade):]*=fade[::-1]
    return y
def pulse(sec,f,g=None,flavor='glass',att=.01,rel=.11):
    t=time(sec);return osc(t,f,g,flavor)*env(t,att,rel)
def enc(name,samples,bitrate,binfmt='mp3'):
    data=np.rint(np.clip(samples,-.999,.999)*32767).astype('<i2')
    channels=1 if data.ndim==1 else data.shape[1]
    with tempfile.TemporaryDirectory() as temp:
        wav=Path(temp)/'mix.wav'
        with wave.open(str(wav),'wb') as f:
            f.setnchannels(channels);f.setsampwidth(2);f.setframerate(SR);f.writeframes(data.tobytes())
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),'-c:a','libmp3lame','-b:a',bitrate,'-map_metadata','-1',str(OUT/(name+'.mp3'))],check=True)
    return dict(bytes=(OUT/(name+'.mp3')).stat().st_size,rmsDb=round(pow_db(samples),1),peakDb=round(20*np.log10(np.max(np.abs(samples))),1),durationSeconds=len(data)/SR)

# Per-card instrument, root pitch, color-register ratio, body weight, movement and motif.
# A common action grammar makes a hit legible in the mix, not one shared hit sound.
PROFILES={
 'scrapBot':('metal',280,1.56,.71,'ratchet',[0,5,2]),
 'laserDrone':('buzz',560,2.02,.31,'beam',[0,12,7]),
 'streetBrawler':('wood',146,1.21,.94,'slam',[0,3,-5]),
 'alienSwarm':('water',464,1.25,.26,'trill',[0,8,3]),
 'hacker':('buzz',388,1.81,.27,'code',[0,1,8]),
 'mechTitan':('metal',125,1.34,1.12,'slam',[0,7,5]),
 'raptorRider':('rubber',228,2.14,.65,'bite',[0,7,1]),
 'gooMonster':('water',176,1.30,.85,'glop',[0,-4,6]),
 'turret':('metal',315,1.32,.76,'ratchet',[0,5,12]),
 'plasmaBomb':('buzz',184,2.31,1.08,'blast',[0,8,-2]),
 'freezePulse':('glass',520,1.54,.41,'crystal',[0,7,12]),
 'portal':('choir',331,1.95,.39,'orbit',[0,4,10]),
 'ratPack':('rubber',606,1.12,.18,'trill',[0,-2,9]),
 'rocketKid':('buzz',297,2.08,.58,'rocket',[0,9,5]),
 'teslaCoil':('metal',529,2.22,.45,'spark',[0,2,7]),
 'meteorStrike':('brass',127,2.59,1.17,'blast',[0,1,-7]),
 'gravityWell':('choir',139,1.64,.94,'orbit',[0,-5,4]),
 'cyberYeti':('glass',218,1.73,1.03,'crystal',[0,7,14]),
 'octoOverlord':('water',177,1.78,.83,'tide',[0,2,9]),
 'junkGolem':('metal',164,1.63,1.02,'ratchet',[0,4,-3]),
 'stormWyrm':('buzz',195,2.36,.90,'spark',[0,3,11]),
 'voidColossus':('choir',108,1.43,1.16,'orbit',[0,1,-6]),
 'ravenQueen':('choir',335,1.64,.49,'flutter',[0,3,10]),
 'mechaShark':('metal',199,1.71,.80,'bite',[0,-3,6]),
 'graffitiKid':('glass',495,1.61,.33,'spray',[0,2,11]),
 'skateGoblins':('wood',345,1.47,.39,'skate',[0,4,9]),
 'bubbleCannon':('water',434,1.43,.44,'glop',[0,5,12]),
 'fireflyDrones':('glass',770,1.24,.13,'trill',[0,12,16]),
 'pogoBot':('rubber',360,1.69,.46,'bounce',[0,6,13]),
 'sabreTooth':('rubber',212,1.72,.72,'bite',[0,1,-3]),
 'ninjaFrog':('rubber',525,1.38,.34,'flutter',[0,-5,1]),
 'boomBox':('brass',163,1.24,.78,'bass',[0,3,7]),
 'jetpackChimp':('rubber',318,2.34,.52,'rocket',[0,5,9]),
 'woollyMammoth':('brass',153,1.51,1.09,'slam',[0,3,8]),
 'timeWarp':('glass',410,1.35,.38,'orbit',[0,8,5]),
 'thunderRhino':('metal',149,2.56,1.07,'spark',[0,7,10]),
 'phoenix':('brass',368,2.01,.58,'flame',[0,7,16]),
 'mushroomMob':('wood',470,1.29,.24,'bounce',[0,5,9]),
 'skyHarpoon':('metal',262,2.05,.75,'throw',[0,2,12]),
 'mirrorKnight':('glass',396,1.52,.68,'crystal',[0,7,11]),
 'snowballRoller':('water',252,1.47,.72,'crystal',[0,-3,-8]),
 'lanternGhost':('choir',372,1.32,.36,'flutter',[0,3,12]),
 'beehive':('buzz',471,1.28,.35,'trill',[0,2,6]),
 'tarPit':('rubber',156,1.42,.76,'glop',[0,-5,-8]),
 'healingRain':('glass',523,1.41,.36,'tide',[0,7,14]),
 'riftjawLeviathan':('water',114,2.22,1.16,'bite',[0,7,-5]),
 'pinballPunk':('metal',588,1.38,.47,'bounce',[0,4,12]),
 'grudgeGorilla':('wood',171,1.55,.89,'slam',[0,5,-7]),
 'wreckingDuchess':('brass',178,1.89,1.02,'skate',[0,7,15]),
 'mimicMuncher':('wood',202,1.50,.62,'bite',[0,1,-5]),
 'boomerangBakery':('wood',368,1.82,.56,'throw',[0,4,7]),
 'floorIsLava':('brass',184,1.98,.88,'flame',[0,-3,9]),
 'uTurnSiren':('buzz',444,1.50,.55,'orbit',[0,6,9]),
 'miniBot':('metal',429,1.46,.34,'ratchet',[0,5,2]),
 'smallGoo':('water',290,1.49,.31,'glop',[0,-4,6]),
 'bee':('buzz',698,1.54,.16,'trill',[0,3,7]),
 'raven':('choir',655,1.18,.18,'flutter',[0,3,10]),
 'smallWyrm':('buzz',306,2.21,.42,'spark',[0,3,11]),
 'voidShard':('choir',277,1.65,.45,'orbit',[0,1,-6]),
 'phoenixEgg':('glass',602,1.81,.24,'flame',[0,7,16]),
}
# Frequency range, noise signature, pulse timing. Movement changes envelope/progression, not just pitch.
MOTIONS={
 'ratchet':(600,6300,.10,[.0,.054,.093]),
 'beam':(1200,5500,.07,[.0,.13]),
 'slam':(160,2700,.20,[.0,.085]),
 'trill':(800,4600,.10,[.0,.032,.079,.135]),
 'code':(1400,5700,.10,[.0,.070,.175]),
 'bite':(360,4200,.16,[.0,.038]),
 'glop':(115,1950,.19,[.0,.098,.21]),
 'blast':(95,5600,.25,[.0,.065,.22]),
 'crystal':(1600,7100,.13,[.0,.11,.19]),
 'orbit':(280,4300,.14,[.0,.112,.252]),
 'rocket':(240,6900,.22,[.0,.12,.225]),
 'spark':(960,7300,.22,[.0,.041,.077]),
 'tide':(280,4700,.18,[.0,.062,.22]),
 'flutter':(540,4800,.19,[.0,.104,.18]),
 'spray':(2700,7400,.23,[.0,.096]),
 'skate':(450,3900,.17,[.0,.066,.169]),
 'bounce':(490,5200,.14,[.0,.059,.143]),
 'bass':(75,1900,.11,[.0,.11,.22]),
 'flame':(350,6300,.24,[.0,.031,.126,.198]),
 'throw':(650,5100,.14,[.0,.146,.245]),
}
ACTIONS={'deploy':(.44,.63,.14), 'attack':(.24,.78,.075), 'hit':(.19,.71,.06),'death':(.48,.56,.151),'ability':(.74,.79,.22)}
SPELLS={
 'plasmaBomb','freezePulse','portal','meteorStrike','gravityWell','timeWarp','tarPit','healingRain','floorIsLava','uTurnSiren'
}
UI={
 'click':('wood',[76],.088,.70),'tab':('glass',[69,73],.145,.65),'deny':('rubber',[53,49],.22,.77),
 'offer':('glass',[62,67,69,74],.67,.78),'unstoppable':('brass',[45,52,57,64,69,76],1.29,1.15),
 'pick':('glass',[69,74,78],.43,.79),'win':('brass',[62,66,69,74,78],1.52,1.0),
 'lose':('choir',[62,60,57,50],1.2,.77),'draw':('wood',[64,67,64],.74,.70),
 'towerHit':('metal',[44,37],.22,.77),'towerShot':('rubber',[49,43],.19,.63),
 'towerFall':('metal',[40,33,29],.91,1.05),'crown':('glass',[66,69,74,78],.85,.86),
 'double':('brass',[57,64,69],.65,.85),'overtime':('brass',[45,48,55,57],.89,.96),
 'stomp':('wood',[35,28],.32,.83),'boomFall':('buzz',[72,60,44],.56,.78),
 'boom':('wood',[38,32],.44,1.0),'freeze':('glass',[81,76,84],.35,.57),
 'portal':('choir',[69,74,81],.43,.63),'hack':('rubber',[71,67,77],.23,.54),
 'zap':('buzz',[76,66],.15,.50),'draw1':('wood',[78],.09,.47),'place':('rubber',[57,53],.19,.65),
 'elixirFull':('glass',[74,78,81],.44,.60),'chestArrival':('wood',[48,55],.35,.72),
 'chestOpen':('metal',[57,62,69,74],.78,.91),'revealCoin':('metal',[75,82],.32,.65),
 'revealGem':('glass',[72,77,84],.41,.63),'revealCard':('wood',[63,68],.31,.57),
 'revealEpic':('glass',[63,70,75],.54,.76),'revealJackpot':('brass',[65,69,72,77,81],.88,.93),
 'matchStart':('brass',[57,62,69,74],.82,.80),
 'chestOpenWooden':('wood',[51,56,63],.59,.79),
 'chestOpenSilver':('metal',[61,65,70,73],.69,.87),
 'chestOpenGold':('brass',[62,66,69,74],.76,.90),
 'chestOpenLegendary':('glass',[58,65,69,77,81],.87,.92),
 'chestOpenChaos':('buzz',[43,55,62,66,74,82],1.00,1.04),
}
def hz(m):return 440*2**((m-69)/12)
def card_voice(card,action):
    flavor,root,ratio,weight,motion,steps=PROFILES[card]
    lo,hi,rough,times=MOTIONS[motion]
    length,drop,tail=ACTIONS[action]
    if card in SPELLS:
        length+=.16 if action=='deploy' else .21 if action in ('attack','ability') else .06
    if action in ('death','ability'):length+=weight*.13
    if action=='deploy':length+=weight*.055
    y=zeros(length); t=time(length); r=rng(card+'-'+action)
    # Downward compact transients vs gathering cast, risers or collapsing casts.
    mids=root*(1 if action in ('attack','ability') else .70 if action=='death' else .87 if action=='deploy' else 1.24)
    if action=='attack':
        if motion in ('beam','throw','rocket','skate'):degrees=[steps[1],steps[-1],-3,0]
        else:degrees=[0,steps[1],steps[-1],2]
    elif action=='death':degrees=[steps[-1],steps[1],0,-8]
    elif action=='hit':degrees=[steps[1],-2,steps[-1],-5]
    else: degrees=[0,steps[1],steps[-1],steps[-1]+7]
    for i,sec in enumerate(times):
        sec*=.56 if action=='hit' else .78 if action=='attack' else 1.34 if action=='ability' else 1.12
        f=mids*2**(degrees[i]/12)
        falling=(action in ('attack','hit','death') and motion not in ('bounce','trill','crystal')) or (card=='gravityWell' and action=='attack')
        to=f*(drop if falling else (ratio**(.51 if action=='ability' else .27)))
        grain=pulse(min(length-sec,.14+length*.27),f,to,flavor,.004 if action in ('hit','attack') else .014,tail)
        add(y,grain,sec,(1-i*.14)*(.51 if action=='hit' else .65))
        if motion in ('crystal','glop','tide','bounce','trill','ratchet','orbit'):
            ring=pulse(min(length-sec,.07+length*.34),f*ratio,None,'water' if motion in ('glop','tide') else 'glass',.005,tail*.66)
            add(y,ring,sec+.021,.27-i*.035)
    noise_body=noise(t,r,lo,hi)*env(t,.004 if action in ('attack','hit') else .026,tail*(.67 if action=='hit' else 1.03))
    if motion in ('rocket','tide','flame','spray','spark'):noise_body*=.72+.28*np.sin(2*np.pi*(26 if motion=='spark' else 9)*t)
    y+=rough*noise_body
    if weight>.48:
        at=.06 if action=='deploy' else .11 if action=='ability' else 0
        f=92+70*weight
        body=pulse(min(length-at,.20+weight*.15),f,f*(.45 if action in ('hit','death') else .62),'rubber',.005,tail*.64)
        add(y,body,at,(.59 if action in ('hit','attack') else .46)*weight)
    if action=='ability':
        # Extended resolving motif uses dominant/open-fifth instead of an arbitrary random sting.
        for i,note in enumerate((0,steps[1],steps[-1],12)):
            p0=.20+i*.071
            add(y,pulse(min(.34,length-p0),mids*2**(note/12)*1.42,None,flavor,.011,.118),p0,.27)
        if card in ('phoenix','stormWyrm','voidColossus','junkGolem','octoOverlord','riftjawLeviathan'):
            add(y,pulse(.35,135,64,'brass',.022,.17),.30,.26)
    target={'deploy':-22,'attack':-23.5,'hit':-27,'death':-24,'ability':-20}[action]
    if card in SPELLS and action in ('attack','ability'):target+=1.1
    return soft_ends(mastered(y,target,-4),.013)
def ui_voice(name):
    flavor,notes,length,power=UI[name]
    y=zeros(length);t=time(length); r=rng('ui-'+name)
    for i,note in enumerate(notes):
        at=(length*.59*i/(len(notes)-1)) if len(notes)>1 else 0
        f=hz(note)
        down=name in ('deny','lose','towerHit','towerShot','towerFall','boom','boomFall','place','stomp')
        note_y=pulse(min(length-at,length*.47+.04),f,f*.79 if down else None,flavor,.007,.087+length*.12)
        add(y,note_y,at,.72/(1+.08*i))
        if name.startswith('chestOpen') or name in ('unstoppable','offer','win','pick','crown','revealJackpot','double','overtime','matchStart'):
            add(y,pulse(min(length-at,.38),f/2,None,'brass',.02,.17),at,.26)
    if name.startswith('chestOpen') or name in ('towerFall','towerHit','towerShot','chestArrival','unstoppable','draw1','boom','stomp','boomFall'):
        y+=noise(t,r,110,5400 if name!='towerFall' else 3200)*env(t,.011,.085+length*.16)*(.36 if name in ('towerFall','towerHit') else .25)
        add(y,pulse(min(length,.34),126 if name.startswith('chestOpen') else 91,47,'rubber',.006,.12),0,.3*power)
    if name.startswith('chestOpen') or name in ('unstoppable','win','revealJackpot','crown','revealGem'):
        for i in range(6 if name in ('unstoppable','win') else 4):
            at=length*(.32+.06*i)
            add(y,pulse(min(length-at,.24),hz(notes[-1]+7+i*2),None,'glass',.005,.105),at,.11)
    target=-27 if name in ('click','tab','draw1','deny') else -23 if length<.51 else -20.5
    if name in ('towerShot','towerHit'): target=-24.5
    return soft_ends(mastered(y,target,-4),.014)
def music(track):
    menu=track=='menu';lvl={'menu':0,'battle':0,'double':1,'overtime':2}[track]; r=rng('music-kit')
    bpm=100 if menu else 120
    beat=60/bpm; size=8*4*beat
    L=zeros(size);R=zeros(size)
    def play(sample,when,amp,pan=.0):
        add(L,sample,when,amp*np.sqrt(1-pan),True);add(R,sample,when,amp*np.sqrt(1+pan),True)
    BASS=[50,46,53,48,50,46,48,45]
    tri=[[62,65,69],[58,62,65],[60,65,69],[60,64,67],[62,65,69],[58,62,65],[60,64,67],[57,61,64]]
    lead=[[(.0,74),(.75,77),(1.5,81),(2.5,77),(3,76)],[(.0,74),(1.25,70),(2.25,72),(3,74)],[(.0,77),(.75,81),(1.5,84),(2.5,81),(3,79)],[(.0,76),(1,79),(2.5,74),(3.25,72)],[(.0,74),(.75,77),(1.75,81),(2.75,86),(3.5,84)],[(.0,82),(.75,81),(1.5,77),(2.5,74),(3.25,77)],[(.0,79),(1,76),(2.5,79),(3.25,82)],[(.0,81),(.75,76),(1.5,73),(2.5,76),(3.25,73)]]
    tk=time(.26)
    kick=np.sin(phase(tk,122,49))*env(tk,.005,.075)
    tn=time(.22)
    snare=noise(tn,r,420,6200)*env(tn,.003,.07)*.85+pulse(.22,188,83,'wood',.002,.07)*.37
    th=time(.105)
    hat=noise(th,r,3500,12700)*env(th,.002,.03)
    for j in range(8):
        base=j*4*beat
        chord=tri[j]
        for k,m in enumerate(chord):
            dur=4*beat+.56
            t=time(dur)
            pad=osc(t,hz(m),None,'choir')*env(t,.24,1.04)
            pad*=np.minimum(1,(dur-t)/.39)
            play(pad,base+k*.037,.039 if menu else .027,(-.42,.23,.40)[k])
        bass=([0,2.0] if menu else ([0,.75,1.5,2.0,2.75,3.45] if lvl else [0,1.5,2.0,2.75,3.5]))
        for k,b in enumerate(bass):
            f=hz(BASS[j]-12+(0 if k%3!=1 else 7))
            samp=pulse(beat*(1.45 if menu else .48),f,None,'rubber',.016,.24 if menu else .126)
            play(samp,base+b*beat,.11 if menu else .23,0)
        for k,(b,m) in enumerate(lead[j]):
            if not menu and (j%2==1 and k in (0,3)) and lvl==0:continue
            delay=.012 if k%2 else 0
            f=hz(m-(0 if menu else 12))
            samp=pulse(beat*(1.35 if menu else .65),f,None,'wood' if menu else 'brass',.008,.24 if menu else .135)
            play(samp,base+b*beat+delay,.14 if menu else .115,-.24)
            play(samp,base+(b+.37)*beat,.029,.44)
            if lvl and j in (0,2,4,6):
                play(pulse(.245,hz(m+7 if lvl==2 else m),None,'glass',.013,.12),base+(b+.34)*beat,.041 if lvl==1 else .065,.38)
        for b in ([0.,2.] if menu else ([0,.75,2,2.75,3.37] if lvl==2 else [0,1.45,2.05,3.5] if lvl==1 else [0,2,2.76])):
            play(kick,base+b*beat,.07 if menu else .21+lvl*.023,0)
        for b in ([1.96] if menu else [1,3] if lvl<2 else [1,2.50,3,3.75]):
            play(snare,base+b*beat,.036 if menu else .102+lvl*.021,.10)
        hats=[.5,1.5,2.5,3.5] if (menu or not lvl) else np.arange(0,4,.5) if lvl==1 else np.arange(0,4,.25)
        for k,b in enumerate(hats):
            play(hat,base+float(b)*beat+.011*(k%2),(.04 if menu else .065+lvl*.007)*(1 if k%3==0 else .64),-.36 if k%2 else .33)
        if lvl==2:
            for b in (.25,1.12,2.25,3.12):
                f=hz(BASS[j]+12+int(b%2)*7)
                play(pulse(.16,f,None,'buzz',.006,.085),base+b*beat,.047,.25)
    both=np.stack((L,R),axis=1)
    # Stereo shared gain, with no artificial silence and tight seam safety for resampled playback.
    both=mastered(both.T,-22.5+(0 if menu else lvl*.45),-5).T
    window=96
    head=both[:window].copy();tail=both[-window:].copy()
    continuous=(tail+head)*.5
    w=np.linspace(1,0,window)[:,None]
    both[:window]=head*(1-w)+continuous[-1]*w
    both[-window:]=tail*w+continuous[-1]*(1-w)
    return both,bpm

def main():
    balance=(ROOT/'packages/chaos-core/src/balance.ts').read_text()
    ids=set(re.findall(r"id:\s*'([A-Za-z][\w]+)'\s*,\s*name:\s*'[^']+'\s*,\s*cost:",balance))
    missing=ids-set(PROFILES)
    assert not missing,missing
    clips={};parts=[];cursor=0;gap=zeros(.064)
    def part(k,y):
        nonlocal cursor
        assert cursor%1==0 and np.max(np.abs(y))<.89 and pow_db(y)>-34,k
        clips[k]={'o':round(cursor/SR,6),'d':round(len(y)/SR,6),'rms':round(pow_db(y),1)}
        parts.extend((y,gap));cursor+=len(y)+len(gap)
    parts.append(gap);cursor+=len(gap)
    for name in UI:part('ui:'+name,ui_voice(name))
    for card in PROFILES:
        for action in ACTIONS:part('card:'+card+':'+action,card_voice(card,action))
    report={'sprite':enc('sfx',np.concatenate(parts),'56k'),'tracks':{}}
    for track in ('menu','battle','double','overtime'):
        y,bpm=music(track);report['tracks'][track]={**enc(track,y,'72k'),'loopSeconds':len(y)/SR,'bpm':bpm}
    (OUT/'sfx.json').write_text(json.dumps({'clips':clips,'tracks':report['tracks'],'sampleRate':SR},separators=(',',':'))+'\n')
    print(json.dumps({'cardProfiles':len(PROFILES),'currentBalanceIds':len(ids),'cues':len(clips),**report},indent=2))
if __name__=='__main__':main()
