"""Reng-e par: a dance in Bayat-e Esfahan on D, 6/8. Santur, tar, oud, kamancheh, ney, tombak and daf."""
import numpy as np, synth as S, recorded as fl, soundfile as so
from score import *; from tunes import *; from mix import *
BPM=100; U=60/BPM/6; BAR=12*U                       # U: a sixteenth; a beat is six of them
r=np.random.default_rng(12); J=lambda s=.005:float(np.clip(r.normal(0,s),-2.2*s,2.2*s))
O_=''' D2 D, A, D2 F2 E2 D2 | D2 D, A, D2 E2 C2 D2 | D2 D, A, D2 F2 G2 A2 | G2 F2 E2 F2 E2 C2 |'''
N_='''d12 | d6 c2 B2 A2 | B6 A6 | A12 | G6 A2 B2 A2 | G6 F6 | E4 F2 G2 F2 E2 | D12 |
      A6 d6 | e6 f2 e2 d2 | =c6 d2 =c2 B2 | A12 | B4 A2 G2 A2 B2 | A6 G2 F2 E2 | F4 E2 D2 C2 E2 | D12 |'''
T_={k:tune(v,ESF,12,name=k)[0] for k,v in dict(A=FA_A,B=FA_B,C=FA_C,O=O_,N=N_).items()}
FORM=[('O',4,0),('A',8,1),('A',8,2),('B',8,1),('B',8,2),('C',8,1),('A',8,3),('N',16,1),('C',8,2),('A',8,4)]
bars=sum(x[1] for x in FORM); L=bars*BAR; M=Mix(L); print(f'{bars} bars, {L:.1f} s')
san=[];tar=[];oud=[];ney=[];kam=[];dr=[]
sing=lambda sec,at,v,out:out.extend((at+x.t*U+J(.006),x.d*U*(.97 if x.d<4 else .99),x.p,v*(.86+.14*beat(x.t))) for x in T_[sec])
def beat(u):                                          # how much weight a sixteenth has in 6/8
    u%=12; return 1.0 if u==0 else .92 if u==6 else .82 if u in(4,10) else .74 if u%2==0 else .55
def sant(t,p,v,pan=None,kind=S.SANTUR): san.append((t+J(.004),1,p,v*(1+J(.05)),(-.35+(p-62)/60) if pan is None else pan,kind))
def riz(t,d,p,v,rate=15.5,out=san,kind=S.SANTUR_SOFT,pan=-.2,hold=.05):   # the tremolo that lets a struck string sing
    n=max(2,int(round(d*rate)))
    for i in range(n):
        x=i/max(1,n-1); s=v*(.62+.30*np.sin(np.pi*min(1,x*1.15)**.8)+(.10 if i%2==0 else 0)); out.append((t+d*i/n+J(.004),hold,p,s*(1+J(.07)),pan+(.06 if i%2 else -.06),kind))
def mel(sec,at,style):
    """The melody, as each player would give it."""
    N=T_[sec]
    for i,x in enumerate(N):
        t=at+x.t*U; d=x.d*U; w=beat(x.t); hi=(x.p-66)/30; v=(.60+.22*w+.10*hi)
        up=N[i+1].p if i+1<len(N) else x.p
        if style in('plain','full','octave'):
            sant(t,x.p,v)
            if style=='octave' and x.p<76.5: sant(t+.006,x.p+12,v*.42,pan=.05)
            if x.d>=4 and x.d<6: sant(t+2*U,x.p,v*.52); sant(t+3*U,x.p,v*.66)            # long note: struck again on the way
            elif x.d>=6: riz(t+2*U,d-2*U-.02,x.p,v*.62)
            if style in('full','octave') and x.d==2: sant(t+U,x.p-12 if x.p>=62+7 else x.p,v*.34,pan=-.45)          # the left hand answers an octave below
            if r.random()<.16 and x.d>=2 and w>.8 and style!='plain': sant(t-.055,up if abs(up-x.p)<3 else x.p+2,v*.40)  # a grace note
        if style=='low': sant(t,x.p,v*.8)
def tarline(sec,at,oct=0,v0=.62,tremolo=True):
    N=T_[sec]
    for i,x in enumerate(N):
        t=at+x.t*U; d=x.d*U; v=v0*(.72+.28*beat(x.t)); p=x.p+oct
        tar.append((t+.004+J(.006),d*.92,p,v,.38,S.TAR))
        if x.d>=6 and tremolo: riz(t+2*U,d-2*U,p,v*.66,rate=13.5,out=tar,kind=S.TAR,pan=.38,hold=.07)
        elif x.d==4: tar.append((t+2*U+J(.005),U*.9,p,v*.55,.38,S.TAR)); tar.append((t+3*U+J(.005),U*.9,p,v*.7,.38,S.TAR))
        if x.t%12==0: tar.append((t+.012,1.2,50 if p>=57 else 38,v*.34,.30,S.TAR))        # an open string under the first beat
def drone(at,n,line,v=.62):
    """The oud: a low note on each beat, now and then a step on the way."""
    for b in range(n):
        a,c=line[b%len(line)]; t=at+b*BAR
        oud.append((t+J(.005),.50,a,v,-.05,S.OUD)); oud.append((t+6*U+J(.006),.42,c,v*.80,-.05,S.OUD))
        if b%2: oud.append((t+10*U+J(.006),.16,a+12 if a<45 else a,v*.50,-.05,S.OUD))
P1=[(0,'T',.92),(3,'r',.30),(4,'B',.62),(6,'T',.70),(8,'k',.42),(9,'r',.30),(10,'B',.66)]
P2=[(0,'T',.92),(2,'k',.40),(3,'k',.32),(4,'B',.66),(6,'T',.72),(7,'r',.28),(8,'k',.46),(9,'k',.34),(10,'B',.68),(11,'r',.26)]
FILL=[(0,'T',.90),(2,'k',.42),(4,'B',.66)]+[(6+i*.75,'r',.34+.05*i) for i in range(6)]+[(10.5,'S',.60)]
def tombak(at,n,busy=1,v=1.0):
    for b in range(n):
        pat=FILL if (b%8==7 or (busy>1 and b%4==3)) else P2 if busy>1 or b%2 else P1
        for u,k,s in pat: dr.append(('t',at+(b*12+u)*U+J(.004),k,s*v*(1+J(.05)),(-.10 if k in'TB' else .12)))
def daf(at,n,v=1.0):
    for b in range(n):
        for u,k,s in [(0,'D',.80),(4,'d',.50),(6,'D',.46),(8,'j',.40),(10,'d',.56)]+([(9,'d',.3),(11,'d',.42)] if b%4==3 else []): dr.append(('d',at+(b*12+u)*U+J(.005),k,s*v*(1+J(.05)),.10))
D=(38,45);A=(45,40)
LA=[D,D,(41,38),(45,45),D,(38,43),(43,45),D]; LB=[A,(45,38),(38,38),(40,45),A,(45,38),(48,40),A]; LC=[D,(41,38),(45,40),A,D,(43,38),(45,45),(45,38)]; LN=[D,(38,45),(43,45),A,(43,43),(43,38),(40,45),D,(45,38),(40,38),(48,40),A,(43,38),(45,43),(41,45),D]
at=0
for sec,n,kind in FORM:
    if sec=='O': mel('O',at,'low'); drone(at,n,[D,D,D,(38,45)],.5); tombak(at,n,1,.62)
    if sec=='A':
        mel('A',at,{1:'plain',2:'full',3:'octave',4:'octave'}[kind]); drone(at,n,LA,.56 if kind==1 else .64)
        if kind>=2: tarline('A',at,0 if kind!=3 else -12,.50 if kind==2 else .58)
        tombak(at,n,1 if kind<3 else 2,.72 if kind==1 else .9)
        if kind==3: sing('A',at,.50,kam)
        if kind==4: daf(at,n,.75); sing('A',at,.60,kam); sing('A',at,.50,ney)
    if sec=='B':
        tarline('B',at,0,.66); drone(at,n,LB,.6); tombak(at,n,kind,.85)
        if kind==2: mel('B',at,'full'); sing('B',at,.66,kam)
        else:
            for x in T_['B']:                                              # the santur only comments, low and high
                if x.t%12==0: sant(at+x.t*U,57,.42); sant(at+(x.t+2)*U,64,.34); sant(at+(x.t+3)*U,69,.30); sant(at+(x.t+6)*U,62,.36); sant(at+(x.t+8)*U,69,.30); sant(at+(x.t+9)*U,74,.26)
    if sec=='C': mel('C',at,'full' if kind==1 else 'octave'); tarline('C',at,-12,.60); drone(at,n,LC,.66); tombak(at,n,2,.95); daf(at,n,.62 if kind==1 else .8); sing('C',at,.62,kam)
    if sec=='C' and kind==2: sing('C',at,.52,ney)
    if sec=='N':
        ney+=[(at+x.t*U,x.d*U*.985,x.p,.80) for x in T_['N']]; drone(at,n,LN,.55); tombak(at,n,1,.66)
        for b in range(n):                                                 # under the flute the santur keeps turning on two strings
            lo,hi=((57,64) if 8<=b<12 else (62,69))
            for u,p,s in [(0,lo-12,.42),(2,lo,.30),(3,hi,.26),(4,lo,.34),(6,lo-12,.38),(8,hi,.30),(9,lo,.26),(10,hi,.32)]: sant(at+(b*12+u)*U,p,s*(.85+.15*(b%2)))
    at+=n*BAR
ln=M.len; W=lambda ev,early=0:[((t-early)%L,)+tuple(x) for t,*x in ev]          # early: a slow voice begins before the beat, to be heard on it
def recorded(ev,bank,prog,ring,lo=42,span=62,cents=0,dt=0,pan=None):
    """The same notes on a recorded instrument."""
    return fl.render(bank,prog,[(t+dt,ring if ring>0 else h,p+cents/100,lo+span*min(1,v)) for t,h,p,v,pn,k in ev],ln)
sa=W(san); two=recorded(sa,0,15,2.6,cents=-3.0)*np.array([1.05,.8],'float32')+recorded(sa,0,15,2.6,cents=3.0,dt=.003)*np.array([.75,1.0],'float32')
own=S.eq(S.conv(S.strings(sa,ln),S.body([(190,.05,60),(310,.07,55),(520,.09,45),(870,.08,36),(1350,.06,28),(3300,.10,14)],.8)),('low',260,3),('high',2600,7))
M.add('santur',nm(two,-20)+nm(own,-29),0.0,-.12,[('hp',95),('peak',900,-1.5,.8),('high',7500,1.0)],-11)
ta=W(tar); skin=S.body([(330,.12,40),(560,.34,34),(790,.36,28),(1150,.22,22),(1750,.18,16),(2700,.14,12)],.35)
M.add('tar',nm(recorded(ta,16,25,0),-20)+nm(recorded(ta,0,106,0),-24.5)+nm(S.conv(S.strings(ta,ln),skin),-27),-2.5,.32,[('hp',120),('low',240,-1.5)],-12)
ow=W(oud); M.add('oud',nm(recorded(ow,0,24,0),-20)+nm(S.conv(S.strings(ow,ln),S.body([(105,.12,90),(190,.18,70),(330,.12,45),(620,.08,30)],.8)),-24),-6.0,-.04,[('hp',42),('low',110,2.5),('lp',3800)],-20)
def slide(d,i,p):                                     # into a note from just below, and a shake once it has settled
    t=np.arange(0,d,.016); return [(float(x),float(-(.45 if i%3==0 else .22)*np.exp(-x/.032)+.17*np.clip((x-.28)/.35,0,1)*np.sin(2*np.pi*5.1*x+i))) for x in t]
nx=sorted(W(ney,.030)); M.add('ney',fl.render(0,77,[(t,d,p+.11,58+58*v,slide(d,i,p)) for i,(t,d,p,v) in enumerate(nx)],ln),+5.0,.16,[('hp',170),('high',5000,-2)],-7)
kx=sorted(W(kam,.024)); M.add('kamanche',nm(fl.render(0,110,[(t,d,p,52+58*v,slide(d,i,p)) for i,(t,d,p,v) in enumerate(kx)],ln)),-1.5,.10,[('hp',240),('peak',1150,4,1.1),('peak',420,-3,1),('high',4500,-5)],-8)
M.add('tombak',S.drums([(e[1]%L,e[2],e[3],e[4]) for e in dr if e[0]=='t'],ln),-2.5,0,[('hp',50),('low',110,-1),('peak',2500,1.5,1)],-14)
M.add('daf',S.drums([(e[1]%L,e[2],e[3],e[4]) for e in dr if e[0]=='d'],ln,seed=4),-3.0,0,[('hp',42)],-12,1.2)
y=M.finish(rt=1.0,size=.8,bright=.45,dry=6,eq=[('peak',300,-1.0,.8),('high',9000,1.0)])
for n,a,b in M.names: print(f'   {n:8s} loud parts {a:.1f} dB, peak {b:.1f}')
print(M.report); look(y,'Persian'); so.write('persian.wav',y,48000,subtype='FLOAT')
