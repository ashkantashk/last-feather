"""Plays notes on recorded instruments (a SoundFont) through fluidsynth: one stem per call, dry, 48 kHz."""
import subprocess, tempfile, os, numpy as np, soundfile as so
SF='/usr/share/sounds/sf2/MuseScore_General_Full.sf2'; SR=48000
def vlq(n):
    o=[n&127]; n>>=7
    while n: o.append(128|(n&127)); n>>=7
    return bytes(reversed(o))
def render(bank, prog, notes, length, gain=0.5):
    """notes: (start s, length s, pitch as a midi number with cents after the point, velocity 1-127[, curve]).
    curve: [(seconds after the start, bend in semitones)].
    A pitch between two keys goes on a channel of its own, bent to exactly there."""
    TPS=9600  # ticks a second: 480 a beat at 1200 a minute
    tempo=50000
    ev=[]; free=[0.0]*16; fixed={}; order=[c for c in range(16) if c!=9]
    chans=set()
    def add(t,rank,b): ev.append((max(0,round(t*TPS)),rank,b))
    for n in sorted(notes,key=lambda n:n[0]):
        t,d,p,v=n[:4]; curve=n[4] if len(n)>4 else None
        key=int(round(p)); off=p-key
        # notes that are off by the same amount share a channel; one that slides needs its own
        if curve: ch=min(order[8:],key=lambda c:free[c]); free[ch]=t+d+0.3
        else:
            k=round(off,3)
            if k not in fixed:
                if len(fixed)>=8: raise ValueError('too many different shades of pitch')
                fixed[k]=order[len(fixed)]
            ch=fixed[k]
        for dt,b in curve or [(0,0)]:
            x=int(round(8192+(off+b)/2*8192)); x=max(0,min(16383,x))
            add(t+dt-(0.002 if dt==0 else 0),1,bytes([0xE0|ch,x&127,x>>7]))
        chans.add(ch)
        v=int(max(1,min(127,round(v))))
        add(t,2,bytes([0x90|ch,key,v])); add(t+d,0,bytes([0x80|ch,key,64]))
    head=[]
    for ch in chans: head+=[bytes([0xB0|ch,0,bank]),bytes([0xC0|ch,prog]),bytes([0xB0|ch,7,110]),bytes([0xB0|ch,10,64])]
    ev.sort(key=lambda e:(e[0],e[1]))
    trk=b''.join(b'\x00'+h for h in head); trk=b'\x00\xff\x51\x03'+tempo.to_bytes(3,'big')+trk; last=0
    for t,_,b in ev: trk+=vlq(t-last)+b; last=t
    end=round(length*TPS); trk+=vlq(max(0,end-last))+b'\xff\x2f\x00'
    mid=b'MThd\x00\x00\x00\x06\x00\x00\x00\x01'+(480).to_bytes(2,'big')+b'MTrk'+len(trk).to_bytes(4,'big')+trk
    d=tempfile.mkdtemp(); m=d+'/a.mid'; w=d+'/a.wav'; open(m,'wb').write(mid)
    r=subprocess.run(['fluidsynth','-ni','-q','-g',str(gain),'-r',str(SR),'-O','float','-T','wav','-o','synth.reverb.active=0','-o','synth.chorus.active=0','-o','synth.polyphony=512','-o','synth.dynamic-sample-loading=1','-o','synth.midi-bank-select=gs','-F',w,SF,m],capture_output=True,text=True)
    if not os.path.exists(w): raise RuntimeError(r.stderr[-800:])
    x,_=so.read(w,dtype='float32',always_2d=True); os.remove(w); os.remove(m); os.rmdir(d)
    n=round(length*SR); y=np.zeros((n,2),'float32'); y[:min(n,len(x))]=x[:n]
    return y
