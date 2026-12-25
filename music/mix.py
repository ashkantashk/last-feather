"""Puts the players in a room, folds the end of a tune onto its beginning so that it can go round for ever, and finishes the sound."""
import numpy as np, synth as S, pyloudnorm as pyln
from scipy import signal
from scipy.ndimage import minimum_filter1d
SR=48000
db=lambda x:10**(x/20)
nm=lambda x,l=-20:x*(10**(l/20)/np.sqrt((x**2).mean()+1e-12))   # to the same strength
class Mix:
    def __init__(s,length,tail=6.0):
        s.N=round(length*SR); s.T=round(tail*SR); s.len=(s.N+s.T)/SR; s.dry=np.zeros((s.N+s.T,2)); s.wet=np.zeros((s.N+s.T,2)); s.names=[]
    def add(s,name,x,gain=0,pan=0,eq=(),send=-14,width=1.0):
        x=np.asarray(x,'float64')[:s.N+s.T]
        if len(x)<s.N+s.T: x=np.pad(x,((0,s.N+s.T-len(x)),(0,0)))
        if eq: x=S.eq(x,*eq)
        if width!=1: m=x.mean(1,keepdims=True); x=m+(x-m)*width
        x=S.place(x,pan)*db(gain); s.dry+=x; s.wet+=x*db(send)
        e=x[:s.N].mean(1); q=np.sqrt(np.convolve(e*e,np.ones(4800)/4800,'same')); s.names.append((name,20*np.log10(np.percentile(q,90)+1e-9),20*np.log10(abs(x).max()+1e-9)))
    def finish(s,rt=1.4,size=1.0,bright=.5,lufs=-18.0,eq=(),seed=5,dry=0):
        y=s.dry+db(-dry)*S.conv(s.wet,S.room(rt,size,bright,seed=seed))
        y[:s.T]+=y[s.N:s.N+s.T]; y=y[:s.N]                                   # what still sounds at the end sounds on at the beginning
        p=4*SR; x=np.concatenate([y[-p:],y,y[:p]])                           # round and round, so filters have no beginning either
        x=S.eq(x,('hp',38),*eq).astype('float64')
        m=pyln.Meter(SR); x*=db(-18-m.integrated_loudness(x))
        # gentle glue: an rms compressor, 1.8 to 1, slow enough not to pump
        e=signal.lfilter([1-np.exp(-1/(SR*.03))],[1,-np.exp(-1/(SR*.03))],(x**2).max(1)); lev=10*np.log10(e+1e-9)
        g=-np.maximum(0,lev+15)*(1-1/1.8); g=signal.lfilter([1-np.exp(-1/(SR*.12))],[1,-np.exp(-1/(SR*.12))],g); x*=db(g)[:,None]
        x*=db(lufs-m.integrated_loudness(x)); pk=abs(x).max(); lim=db(-2.0)
        # peaks: look ahead 2 ms and turn down in time
        need=np.minimum(1,lim/np.maximum(1e-9,abs(x).max(1))); w=int(.002*SR)
        hold=minimum_filter1d(need,2*w+1); sm=signal.sosfiltfilt(signal.butter(1,60,fs=SR,output='sos'),hold); x*=np.minimum(sm,hold)[:,None]
        s.report=dict(peak_before=20*np.log10(pk),limited=20*np.log10(hold.min()),lufs=m.integrated_loudness(x))
        return x[p:p+s.N].astype('float32')
def look(y,name=''):
    """What there is to say about a tune without ears."""
    m=pyln.Meter(SR); f,P=signal.welch(y.mean(1),SR,nperseg=8192); tot=P.sum(); bands=[(38,120,'bass'),(120,300,'low'),(300,800,'mid'),(800,2500,'voice'),(2500,6000,'bright'),(6000,16000,'air')]
    print(name,f'{len(y)/SR:.2f} s, {m.integrated_loudness(y):.1f} LUFS, peak {20*np.log10(abs(y).max()):.1f} dB, crest {20*np.log10(abs(y).max()/np.sqrt((y**2).mean())):.1f} dB, left-right {np.corrcoef(y.T)[0,1]:.2f}')
    print('   ',' '.join(f'{n} {10*np.log10(P[(f>=a)&(f<b)].sum()/tot):.0f}' for a,b,n in bands),'dB of the whole; seam jump',round(float(abs(y[0]-y[-1]).max()),4),'typical step',round(float(np.abs(np.diff(y,axis=0)).mean()),4))
    k=int(len(y)/SR//8); st=[m.integrated_loudness(y[int(i*len(y)/k):int((i+1)*len(y)/k)]) for i in range(k)]; print('    loudness through the piece:',' '.join(f'{v:.0f}' for v in st))
