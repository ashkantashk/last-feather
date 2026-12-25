"""Fjerhopsa: a hopsa in D for accordion and fiddle, its trio in G for clarinet and harp, and a turn through B minor."""
import numpy as np, soundfile as so
from band import *; from tunes import *
BPM=104; U=60/BPM/4; GS=[2,4,6,7,9,11,1]; GG=[7,9,11,0,2,4,6]
T_={k:tune(v,G if k=='C' else Dmaj,8,name=k)[0] for k,v in dict(A=DA_A,B=DA_B,C=DA_C,D=DA_D).items()}; C_={k:changes(v,8)[0] for k,v in dict(A=DA_Ac,B=DA_Bc,C=DA_Cc,D=DA_Dc).items()}
FORM=[('A1',8),('A2',8),('B1',8),('B2',8),('C1',16),('D1',8),('D2',8),('A3',8),('B3',8)]; bars=sum(n for _,n in FORM); L=bars*8*U; B=Band(U,L,.05,seed=8); B.early=dict(accordion=.046,fiddle=.024,clarinet=.026,squeeze=.055,bass=.040,cello=.012,pizz2=.020); M=Mix(L,5); print(f'{bars} bars, {L:.2f} s')
dr=[]; hit=lambda x,k,v,pan=0:dr.append(((B.T(x)+B.J(.004))%L,k,v*(1+B.J(.05)),pan))
def bass(at,n,ch,v,who='bass',walk=0):
    for b in range(n):
        for t,d,c in [c for c in ch if b*8<=c[0]<b*8+8]:
            r,_,_=chord(c); lo=28+(r-4)%12; fifth=lo+7 if lo+7<=43 else lo-5
            B.play(who,at+t,2.7,lo,v)
            if d==8:
                nx=[c for c in ch if c[0]==(b*8+8)%(n*8)][0]; q=28+(chord(nx[2])[0]-4)%12
                if walk and b%4==3 and q!=lo: B.play(who,at+t+4,1.8,fifth,v*.9); w=q+(2 if q<fifth else -1); B.play(who,at+t+6,1.6,lo if any((w-y)%12 in(1,11) for y in chord(c)[1]) else w,v*.8)
                else: B.play(who,at+t+4,2.7,fifth,v*.9)
def after(at,ch,who,shapes,v,d=1.1,**k):             # the chord comes after the bass: hum-pa, hum-pa
    for t,dd,c in ch:
        for x in np.arange(t,t+dd,4): B.strum(who,at+x+2,d,shapes[c][-4:],v*(1 if x%8==0 else .92),**k)
SQ={'D':(62,66,69),'A7':(61,64,67),'G':(62,67,71),'Em':(64,67,71),'Bm':(62,66,71),'F#m':(61,66,69),'F#':(61,66,70),'A':(61,64,69),'C':(60,64,67),'Am':(60,64,69),'D7':(60,66,69)}
PN={k:(v[0]-12,)+v for k,v in SQ.items()}
def harp(at,ch,v):
    for t,d,c in ch:
        _,tones,_=chord(c); q=[p for p in range(50,80) if p%12 in tones]; k=next(i for i,p in enumerate(q) if p%12==chord(c)[0]); seq=[k,k+1,k+2,k+3,k+4,k+3,k+2,k+1]
        for i in range(int(d)): B.play('harp',at+t+i,min(4,d-i),q[min(len(q)-1,seq[i])],v*(1 if i==0 else .72 if i%2 else .82))
def pad(at,ch,who,v,shapes=SQ):
    for t,d,c in ch:
        for p in shapes[c]: B.play(who,at+t,d*.98,p,v)
at=0
for name,n in FORM:
    k=name[0]; mel,ch=T_[k],C_[k]; sec=second(mel,ch,GG if k=='C' else GS)
    if name=='A1': B.line('accordion',mel,at,0,.62,cut=.25,hold=.86); after(at,ch,'guitar',GTR,.46); bass(at,n,ch,.52)
    if name=='A2': B.line('accordion',mel,at,0,.68,cut=.35,hold=.86); B.line('fiddle',sec,at,0,.56,cut=.1); after(at,ch,'guitar',GTR,.54); bass(at,n,ch,.64,walk=1)
    if name=='B1': B.line('fiddle',mel,at,0,.74,cut=.4,slide=True); after(at,ch,'squeeze',SQ,.46,d=.9,spread=.003); after(at,ch,'guitar',GTR,.50); bass(at,n,ch,.64,walk=1)
    if name=='B2': B.line('fiddle',mel,at,0,.74,cut=.4,slide=True); B.line('accordion',sec,at,0,.56,hold=.86); after(at,ch,'guitar',GTR,.54); after(at,ch,'piano',PN,.42,spread=.002); bass(at,n,ch,.70,walk=1)
    if name=='C1':
        B.line('clarinet',mel,at,-0,.64,hold=.97,accent=.08,slide=True); harp(at,ch,.50); bass(at,n,ch,.50,'cello'); pad(at,ch,'strings',.34)
        late=[x for x in sec if x.t>=64]; B.line('fiddle',late,at,0,.50,hold=.98,accent=.06); 
    if name=='D1': B.line('pizz',mel,at,0,.74,hold=.8); B.line('pizz2',sec,at,-12,.54,hold=.8); after(at,ch,'guitar',GTR,.46); bass(at,n,ch,.60,walk=1)
    if name=='D2': B.line('fiddle',mel,at,0,.76,cut=.4,slide=True); B.line('pizz',mel,at,0,.50,hold=.8); B.line('clarinet',sec,at,0,.44,hold=.85); after(at,ch,'guitar',GTR,.54); after(at,ch,'squeeze',SQ,.44,d=.9,spread=.003); bass(at,n,ch,.70,walk=1)
    if name in('A3','B3'):
        B.line('fiddle',mel,at,0,.74,cut=.45,slide=True); B.line('accordion',mel,at,0,.68,cut=.3,hold=.86); B.line('clarinet',sec,at,0,.50,hold=.85); 
        after(at,ch,'guitar',GTR,.56); after(at,ch,'piano',PN,.48,spread=.002); bass(at,n,ch,.76,walk=1)
    for b in range(n):
        x=at+b*8
        if name in('A2','B1'): hit(x,'f',.26); hit(x+4,'f',.20)
        if name in('B2','D2','A3','B3'): hit(x,'f',.46); hit(x+4,'f',.36); hit(x+2,'j',.45,.3); hit(x+6,'j',.5,.3)
        if name in('A3','B3'): hit(x+2,'c',.26,-.2); hit(x+6,'c',.30,-.2)
        if name=='D1': hit(x+2,'w',.20,.3); hit(x+6,'w',.22,.3); hit(x,'f',.22)
        if name in('B2','D2','A3','B3') and b==7: hit(x+5,'f',.24); hit(x+6,'f',.30); hit(x+7,'f',.26)
    at+=n*8
ln=M.len; add=M.add; rec=lambda *a,**k:B.rec(*a[:3],ln,*a[3:],**k)
add('accordion',nm(rec('accordion',8,21)),1.0,-.14,[('hp',160),('peak',2600,-1.5,.8),('high',7000,-3)],-10)
add('fiddle',nm(rec('fiddle',0,110)),1.5,.24,[('hp',190),('peak',2800,-2,.8),('high',7000,-3)],-9)
add('clarinet',nm(rec('clarinet',0,71)),-3.5,.10,[('hp',130)],-8)
add('squeeze',nm(rec('squeeze',0,21)),-12,-.30,[('hp',200),('lp',4500)],-11)
add('guitar',nm(rec('guitar',0,24)),-5.0,-.30,[('hp',100),('high',4000,3)],-14)
add('piano',nm(rec('piano',0,0)),-9.5,.34,[('hp',150)],-12)
add('harp',nm(rec('harp',0,46)),-6.0,-.36,[('hp',110)],-9)
add('strings',nm(rec('strings',20,49)),-15,.0,[('hp',200),('lp',5000)],-6)
add('pizz',nm(rec('pizz',20,45)),-3.5,-.12,[('hp',150),('high',3000,3)],-9)
add('pizz2',nm(rec('pizz2',30,45)),-7,.25,[('hp',110)],-9)
add('cello',nm(rec('cello',40,45)),-7,.06,[('hp',45)],-14)
add('bass',nm(rec('bass',50,45)),-1.0,0,[('hp',40),('low',95,2),('high',900,2)],-20)
add('drums',S.drums(dr,ln),-3.0,.02,[('hp',50)],-13)
y=M.finish(rt=1.0,size=.85,bright=.45,dry=4,eq=[('peak',420,-1.5,.7),('low',120,1),('high',8000,2)])
for n,a,b in M.names: print(f'   {n:9s} loud parts {a:.1f} dB, peak {b:.1f}')
print(M.report); look(y,'Danish'); so.write('danish.wav',y,48000,subtype='FLOAT')
