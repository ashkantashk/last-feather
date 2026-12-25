"""Instruments made here: strings (strings.c), hand drums, flute, and the room they all stand in."""
import numpy as np, subprocess, tempfile, os
from scipy import signal
SR=48000
SANTUR,SANTUR_SOFT,TAR,SETAR,OUD,MANDOLIN,STEEL,NYLON=range(8)
hz=lambda p:440*2**((p-69)/12)
def strings(notes,length):
    """notes: (start, hold, pitch, velocity 0-1, pan -1..1, kind)"""
    d=tempfile.mkdtemp(); 
    with open(d+'/n','w') as f:
        for t,h,p,v,pan,k in notes: f.write(f'{t:.6f} {hz(p):.6f} {v:.4f} {pan:.3f} {h:.4f} {k}\n')
    subprocess.run([os.path.join(os.path.dirname(os.path.abspath(__file__)),'strings'),d+'/n',d+'/o',f'{length:.6f}'],check=True)
    x=np.fromfile(d+'/o','float32').reshape(-1,2); os.remove(d+'/n'); os.remove(d+'/o'); os.rmdir(d); return x
def body(modes,direct=1.0,ms=90,seed=1):
    """The sounding box: (frequency, strength, time to die away in ms) for each way it can swing."""
    r=np.random.default_rng(seed); n=int(SR*ms/1000); t=np.arange(n)/SR; h=np.zeros((n,2)); h[0]=direct
    for f,g,T in modes:
        for ch in (0,1): h[:,ch]+=g*2*np.pi*f/SR*np.exp(-6.91*t/(T/1000))*np.sin(2*np.pi*f*(1+0.004*(ch-.5))*t+0.25*r.standard_normal())
    return h
def conv(x,h):
    n=len(x)+len(h)-1; N=signal.oaconvolve
    return np.stack([N(x[:,c],h[:,c] if h.ndim>1 else h)[:len(x)] for c in (0,1)],1).astype('float32')
def eq(x,*bands):
    """('hp',f) ('lp',f) ('peak',f,dB,Q) ('low',f,dB) ('high',f,dB)"""
    for b in bands:
        k=b[0]
        if k in('hp','lp'): s=signal.butter(2,b[1],{'hp':'high','lp':'low'}[k],fs=SR,output='sos'); x=signal.sosfilt(s,x,axis=0); continue
        f,g=b[1],b[2]; A=10**(g/40); w=2*np.pi*f/SR; cs=np.cos(w); sn=np.sin(w)
        if k=='peak': al=sn/(2*b[3]); c=[1+al*A,-2*cs,1-al*A,1+al/A,-2*cs,1-al/A]
        else:
            al=sn/2*np.sqrt(2); q=2*np.sqrt(A)*al; e=1 if k=='low' else -1
            c=[A*((A+1)-e*(A-1)*cs+q),e*2*A*((A-1)-e*(A+1)*cs),A*((A+1)-e*(A-1)*cs-q),(A+1)+e*(A-1)*cs+q,-e*2*((A-1)+e*(A+1)*cs),(A+1)+e*(A-1)*cs-q]
        x=signal.lfilter(np.array(c[:3])/c[3],np.array(c[3:])/c[3],x,axis=0)
    return x.astype('float32')
def room(rt=1.4,size=1.0,bright=0.5,pre=0.012,seed=5):
    """A wooden room: a few early reflections, then a tail whose treble dies first."""
    r=np.random.default_rng(seed); n=int(SR*(rt*1.25+pre)); h=np.zeros((n,2)); t=np.arange(n)/SR
    for i in range(14):
        a=pre+size*(0.004+0.0052*i+0.004*r.random()); k=int(a*SR); g=0.62*np.exp(-i*0.16)*(1 if r.random()>.5 else -1); p=r.random()
        if k<n-8: h[k:k+4,0]+=g*p*np.array([.25,.5,.2,.05]); h[k:k+4,1]+=g*(1-p)*np.array([.25,.5,.2,.05])
    edges=[60,200,500,1200,2800,6000,12000]; rts=[1.05,1.1,1.0,0.85,0.62+0.2*bright,0.36+0.25*bright]
    on=1-np.exp(-np.maximum(0,t-pre)/(0.018*size))
    for (a,b),k in zip(zip(edges,edges[1:]),rts):
        s=signal.butter(2,[a,b],'band',fs=SR,output='sos')
        for ch in (0,1): h[:,ch]+=signal.sosfilt(s,r.standard_normal(n))*np.exp(-6.91*t/(rt*k))*on*0.115
    return h
def place(x,pan=0.0,gain=1.0):
    """Turn the balance of something stereo."""
    return x*np.array([np.cos((pan+1)*np.pi/4),np.sin((pan+1)*np.pi/4)],'float32')*np.float32(1.4142*gain)
# ---- hand drums: a skin swings in a few ways at once, and every touch adds a little noise ------------------
def _modes(fs,amps,t60,n,glide=0.0,gt=0.02,rng=None):
    t=np.arange(n)/SR; y=np.zeros(n)
    for f,a,T in zip(fs,amps,t60):
        f*=1+0.012*rng.standard_normal(); ph=2*np.pi*(f*t+f*glide*gt*(1-np.exp(-t/gt)))
        y+=a*(1+0.12*rng.standard_normal())*np.sin(ph+0.3*rng.standard_normal())*np.exp(-6.91*t/T)
    return y
def _noise(lo,hi,T,n,rng):
    s=signal.butter(2,[lo,hi],'band',fs=SR,output='sos'); x=signal.sosfilt(s,rng.standard_normal(n+400))[400:]; return x/np.std(x)*np.exp(-6.91*np.arange(n)/SR/T)
def _grains(k,flo,fhi,T,spread,n,rng):
    """Little rings or bells knocking against each other."""
    y=np.zeros(n)
    for _ in range(k):
        a=int(min(n-10,rng.exponential(spread)*SR)); f=np.exp(rng.uniform(np.log(flo),np.log(fhi))); L=min(n-a,int(T*1.3*SR)); t=np.arange(L)/SR
        y[a:a+L]+=rng.uniform(.3,1)*np.sin(2*np.pi*f*t+rng.uniform(0,6))*np.exp(-6.91*t/(T*rng.uniform(.6,1.2)))*np.exp(-a/SR/(spread*3))
    return y/np.sqrt(k)
def hit(kind,rng):
    N=lambda s:int(s*SR)
    if kind=='T': n=N(.55); y=1.0*_modes([96,171,262,350],[1,.34,.2,.1],[.46,.22,.13,.09],n,.30,.016,rng)+.10*_noise(150,1400,.022,n,rng)+.02*_noise(1500,5000,.012,n,rng)   # tombak, the middle
    elif kind=='B': n=N(.3); y=.62*_modes([318,498,664,835,1060,1420,1880],[.7,1,.75,.55,.42,.3,.2],[.17,.14,.12,.10,.075,.055,.04],n,.02,.01,rng)+.15*_noise(1400,6500,.026,n,rng)     # the edge
    elif kind=='k': n=N(.2); y=.42*_modes([330,520,700,905,1210],[.8,1,.6,.4,.25],[.12,.10,.08,.06,.045],n,.02,.01,rng)+.05*_noise(1200,4500,.018,n,rng)                             # one light finger
    elif kind=='r': n=N(.13); y=.30*_modes([300,470,690,930],[.9,1,.6,.35],[.085,.07,.055,.04],n,.03,.01,rng)+.045*_noise(900,4000,.014,n,rng)                                     # fingers rolling
    elif kind=='S': n=N(.18); y=.42*_modes([540,905,1330,1920,2650],[.7,1,.8,.6,.4],[.09,.08,.06,.05,.035],n,0,.01,rng)+.16*_noise(2600,9000,.018,n,rng)                           # a snapped finger
    elif kind=='D': n=N(.9); y=1.0*_modes([68,122,166,214,290],[1,.5,.3,.2,.12],[.75,.42,.3,.22,.15],n,.16,.022,rng)+.06*_noise(120,900,.03,n,rng)+.13*_grains(46,4200,10500,.05,.045,n,rng) # daf, with its rings
    elif kind=='d': n=N(.45); y=.42*_modes([236,388,560,770,1010],[.8,1,.7,.5,.3],[.2,.16,.12,.09,.06],n,.02,.01,rng)+.07*_noise(900,4500,.022,n,rng)+.20*_grains(56,4200,11000,.05,.04,n,rng)
    elif kind=='j': n=N(.3); y=.20*_grains(34,4500,11500,.045,.03,n,rng)                                                                                                       # only the rings
    elif kind=='O': n=N(.5); y=1.0*_modes([92,150,214,300],[1,.45,.25,.14],[.34,.2,.14,.1],n,.18,.02,rng)+.09*_noise(200,1800,.02,n,rng)                                        # tabor
    elif kind=='o': n=N(.3); y=.5*_modes([150,214,300,420,610],[.8,.9,.7,.5,.3],[.16,.13,.1,.08,.05],n,.04,.01,rng)+.08*_noise(700,3600,.016,n,rng)                              # tabor, the light stick
    elif kind=='b': n=N(.45); y=.30*_grains(16,2900,7200,.16,.022,n,rng)                                                                                                       # bells on a dancer's leg
    elif kind=='f': n=N(.3); y=.95*_modes([84,136,205,318,470],[1,.7,.5,.28,.15],[.12,.09,.07,.05,.035],n,.12,.01,rng)+.10*_noise(90,700,.03,n,rng)                             # a foot on a wooden floor
    elif kind=='c': n=N(.25); y=sum(.33*np.pad(_noise(850+90*i,2600+350*i,.05,n-i*150,rng),(i*150,0))*(1-.12*i) for i in range(3))                                              # hands clapping, not quite together
    elif kind=='w': n=N(.12); y=.55*_modes([905,1460,2380],[1,.5,.25],[.06,.04,.03],n,0,.01,rng)                                                                              # a wooden block
    y[:24]*=np.linspace(0,1,24); return y
_bank={}
def drums(notes,length,seed=3):
    """notes: (start, kind, velocity 0-1, pan). Ten takes of every stroke, so that no two sound the same."""
    r=np.random.default_rng(seed); out=np.zeros((int(length*SR)+SR,2))
    for t,k,v,pan in notes:
        if k not in _bank: rr=np.random.default_rng(ord(k)); _bank[k]=[hit(k,rr) for _ in range(10)]
        y=_bank[k][r.integers(10)]; a=int(t*SR)
        if v<.55: y=signal.lfilter([.35+v*1.18],[1,-(.65-v*1.18)],y)   # a soft touch is a dull one
        out[a:a+len(y),0]+=y*v*np.cos((pan+1)*np.pi/4)*1.414; out[a:a+len(y),1]+=y*v*np.sin((pan+1)*np.pi/4)*1.414
    return out[:int(length*SR)].astype('float32')
# ---- something blown or whistled: one breath over many notes ------------------------------------------------
def breath(notes,length,harm,air=0.10,airq=1.6,vib=(5.2,16,.35),glide=.022,tongue=.25,attack=.03,release=.06,wander=5,seed=9,formant=None):
    """notes: (start, length, pitch, velocity 0-1). harm: strength of each partial. vib: speed, depth in cents, seconds until it starts."""
    r=np.random.default_rng(seed); n=int(length*SR); q=64; m=n//q+2; tt=np.arange(m)*q/SR   # control curves, 750 a second
    pit=np.zeros(m); amp=np.zeros(m); vb=np.zeros(m); last=None
    for i,(t,d,p,v) in enumerate(notes):
        a=int(t*SR/q); b=min(m,int((t+d)*SR/q)); nxt=notes[i+1][0] if i+1<len(notes) else 1e9
        if last is None or t-last[0]>.09: pit[a:]=p-.35*np.exp(-(tt[a:]-t)/.03)      # a new breath starts a touch low
        else: pit[a:]=p+(pit[a-1]-p)*np.exp(-(tt[a:]-t)/glide)
        e=v*(1-np.exp(-(tt[a:b]-t)/attack))*(1+.10*np.sin(np.pi*np.clip((tt[a:b]-t)/max(d,.05),0,1)))
        if last is not None and t-last[0]<.09: e=np.maximum(e,v*(1-tongue*np.exp(-(tt[a:b]-t)/.018)))
        amp[a:b]=e; w=np.clip((tt[a:b]-t-vib[2]*.6)/(vib[2]),0,1); vb[a:b]=w
        if nxt-(t+d)>.03: k=min(m,b+int(release*6*SR/q)); amp[b:k]=amp[b-1]*np.exp(-(tt[b:k]-tt[b-1])/release)
        last=(t+d,)
    s=signal.butter(1,18,fs=SR/q,output='sos'); amp=np.clip(signal.sosfiltfilt(s,amp),0,None)
    slow=signal.sosfilt(signal.butter(1,.9,fs=SR/q,output='sos'),r.standard_normal(m)); slow/=np.std(slow)
    ph=2*np.pi*np.cumsum(vib[0]*(1+.05*slow))*q/SR
    cents=vib[1]*vb*np.sin(ph)+wander*.5*slow; pit=pit+cents/100
    x=np.arange(n)/q; f=440*2**((np.interp(x,np.arange(m),pit)-69)/12); A=np.interp(x,np.arange(m),amp*(1+.09*vb*np.sin(ph+.9)))
    phase=2*np.pi*np.cumsum(f)/SR; y=np.zeros(n)
    for k,g in enumerate(harm,1):
        ok=f*k<15000; y+=g*np.sin(k*phase+k*.7)*A**(1+.35*(k-1))*ok
    # the air: noise that the pipe colours at its own pitch, and some that just escapes
    nz=r.standard_normal(n); lo=signal.sosfilt(signal.butter(2,[1200,6500],'band',fs=SR,output='sos'),nz)
    ns=signal.sosfilt(signal.butter(1,60,fs=SR,output='sos'),r.standard_normal((2,n)),axis=1); ns/=np.std(ns)
    y+=air*airq*A*(ns[0]*np.cos(phase)+ns[1]*np.sin(phase))*.7+air*.55*A*lo/np.std(lo)
    return np.stack([y,y],1).astype('float32')
