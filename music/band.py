"""What the English and the Danish band have in common: chords on guitar and ukulele, a bass, a second voice."""
import numpy as np, recorded as fl, synth as S
from score import *; from mix import *
GTR={'G':(43,47,50,55,59,67),'C':(48,52,55,60,64),'D':(50,57,62,66),'D7':(50,57,60,66),'Am':(45,52,57,60,64),'Em':(40,47,52,55,59,64),'Bm':(47,54,59,62,66),'B7':(47,51,57,59,66),'A7':(45,52,55,61,64),
     'A':(45,52,57,61,64),'F#m':(42,49,54,57,61,66),'F#':(42,49,54,58,61,66),'E7':(40,47,50,56,59,64),'G7':(43,47,50,55,59,65),'Dm':(50,57,62,65),'F#7':(42,49,52,58,61,66)}
UKE={'G':(67,62,67,71),'C':(67,60,64,72),'D':(69,62,66,69),'D7':(69,62,66,72),'Am':(69,60,64,69),'Em':(67,64,67,71),'Bm':(66,62,66,71),'B7':(69,63,66,71),'A7':(67,61,64,69),'A':(69,61,64,69),'F#m':(69,61,66,69),'F#':(70,61,66,70),'E7':(68,62,64,71)}
class Band:
    def __init__(s,unit,length,swing=0.0,seed=1):
        s.u,s.L,s.sw=unit,length,swing; s.r=np.random.default_rng(seed); s.P={}
        s.early={}                                        # who has to begin before the beat to be heard on it: seconds
    def T(s,x):                                           # from units to seconds; with swing the second of two is late
        k=2*np.floor(x/2); f=x-k; g=f*(1+s.sw) if f<1 else (1+s.sw)+(f-1)*(1-s.sw); return (k+g)*s.u
    def J(s,a=.005): return float(np.clip(s.r.normal(0,a),-2.2*a,2.2*a))
    def play(s,who,x,d,p,v,**k):                          # x, d in units
        t=s.T(x); e=s.T(x+d); s.P.setdefault(who,[]).append((t+s.J(k.get('loose',.005))+k.get('late',0),max(.03,(e-t)*k.get('hold',.95)),p,float(np.clip(v*(1+s.J(.045)),.05,1)))+((k['curve'],) if 'curve' in k else ()))
    def strum(s,who,x,d,notes,v,down=True,spread=.011,**k):
        q=notes if down else notes[::-1]
        for i,p in enumerate(q): s.P.setdefault(who,[]).append((s.T(x)+i*spread*(1+s.J(.15))+s.J(.003),max(.04,(s.T(x+d)-s.T(x))*k.get('hold',.9)),p,float(np.clip(v*(1-.05*i)*(1+s.J(.05)),.05,1))))
    def line(s,who,notes,at,oct=0,v=.75,accent=.16,hold=.93,cut=0,every=1,late=0,bar=8,slide=False,arch=.08):
        """A melody: the beat a little stronger, the top of a phrase a little louder, now and then a quick note in front."""
        for i,n in enumerate(notes):
            w=1 if n.t%(bar/2)==0 else .6 if n.t%(bar/4)==0 else .25; vv=v+accent*(w-.5)+arch*np.sin(np.pi*((n.t%(4*bar))/(4*bar)))+(n.p-72)*.004
            k={}
            if slide and n.d>=2: k['curve']=[(0,-.25),(.02,-.12),(.045,0)]
            if cut and n.d>=2 and w>=.6 and s.r.random()<cut: s.P.setdefault(who,[]).append((s.T(at+n.t)-.045+late,.045,n.p+oct+(2 if (round(n.p)%12) in (2,4,7,9,11) else 1),vv*.72))
            s.play(who,at+n.t,n.d,n.p+oct,vv,hold=hold if n.d<4 else min(1,hold+.04),late=late,**k)
    def events(s,who): return [((t-s.early.get(who,0))%s.L,)+tuple(x) for t,*x in s.P.get(who,[])]
    def rec(s,who,bank,prog,ln,lo=38,span=78,ring=None,det=0,dt=0):
        """Play a part on a recorded instrument."""
        return fl.render(bank,prog,[(t+dt,ring or d,p+det/100,lo+span*v)+tuple(c) for t,d,p,v,*c in s.events(who)],ln)
def second(notes,ch,scale,low=3,high=9):
    """A second voice under a tune: thirds, or whatever note of the chord is near."""
    out=[]
    for n in notes:
        k=next(a for a in ch if a[0]-1e-6<=n.t<a[0]+a[1]-1e-6); _,tones,_=chord(k[2]); p=round(n.p); down=[q for q in range(p-1,p-13,-1) if q%12 in scale]; third=down[1]
        if n.t%2==0 and third%12 not in tones: third=next((q for q in range(p-low,p-high-1,-1) if q%12 in tones),third)
        out.append(Note(n.t,n.d,third))
    return out
