"""The Last Feather hornpipe: G major, with a turn into E minor. Whistle, fiddle, recorder, mandolin, ukulele, guitar, squeezebox, bass, tabor and bells."""
import numpy as np, soundfile as so
from band import *; from tunes import *
BPM=156; U=60/BPM/2; BAR=8; GS=[7,9,11,0,2,4,6]
T_={k:tune(v,G,8,name=k)[0] for k,v in dict(A=EN_A,B=EN_B,C=EN_C,D=EN_D).items()}; C_={k:changes(v,8)[0] for k,v in dict(A=EN_Ac,B=EN_Bc,C=EN_Cc,D=EN_Dc).items()}
FORM=['A1','A2','B1','B2','C1','D1','A3','B3']; bars=8*len(FORM); L=bars*BAR*U; B=Band(U,L,.24,seed=4); B.early=dict(whistle=.040,fiddle=.018,recorder=.009,clarinet=.028,squeeze=.060); M=Mix(L,5); print(f'{bars} bars, {L:.2f} s')
dr=[]; hit=lambda x,k,v,pan=0:dr.append(((B.T(x)+B.J(.004))%L,k,v*(1+B.J(.05)),pan))
def bass(at,ch,v,busy=0):
    for b in range(8):
        cs=[c for c in ch if b*8<=c[0]<b*8+8]
        for t,d,c in cs:
            r,tones,_=chord(c); lo=28+(r-4)%12; fifth=lo+7 if lo+7<=43 else lo-5
            B.play('bass',at+t,2.6,lo,v)
            if d==8:
                B.play('bass',at+t+4,2.6,fifth,v*.9)
                if busy and b%4==3: nx=[c for c in ch if c[0]==(b*8+8)%64][0]; q=28+(chord(nx[2])[0]-4)%12; w=q+(2 if q<lo else -1 if q>lo else 2); B.play('bass',at+t+6,1.6,fifth if any((w-y)%12 in(1,11) for y in tones) else w,v*.8)
def vamp(at,ch,who,shapes,v,kind='chick'):
    for t,d,c in ch:
        n=shapes[c]
        for x in np.arange(t,t+d,4):
            if kind=='chick': B.strum(who,at+x+2,1.2,n[-4:],v)
            elif kind=='boom': B.play(who,at+x,1.7,n[0] if x%8==0 else n[1],v*.9); B.strum(who,at+x+2,1.3,n[-4:],v)
            elif kind=='skip': B.strum(who,at+x+2,1.0,n,v); B.strum(who,at+x+3,.8,n[-3:],v*.55,down=False)
            elif kind=='roll':
                for i,j in enumerate([0,2,3,1]): B.play(who,at+x+i,1.5,n[-4:][j],v*(1 if i==0 else .75))
def pad(at,ch,v,lo=55):
    for t,d,c in ch:
        _,tones,_=chord(c); n=sorted(next(q for q in range(lo+i*4,lo+i*4+13) if q%12==x) for i,x in enumerate(tones[:3])); 
        for p in n: B.play('squeeze',at+t,d*.96,p,v)
for i,name in enumerate(FORM):
    at=i*64; k=name[0]; mel,ch=T_[k],C_[k]; sec=second(mel,ch,GS)
    if name=='A1': B.line('whistle',mel,at,12,.66,cut=.25); vamp(at,ch,'uke',UKE,.52,'skip'); bass(at,ch,.46)
    if name=='A2': B.line('whistle',mel,at,12,.72,cut=.35); B.line('fiddle',sec,at,0,.50,cut=.1); vamp(at,ch,'uke',UKE,.46,'skip'); vamp(at,ch,'guitar',GTR,.52,'boom'); bass(at,ch,.62,1)
    if name=='B1': B.line('fiddle',mel,at,0,.74,cut=.45,slide=True); vamp(at,ch,'guitar',GTR,.58,'boom'); pad(at,ch,.42); bass(at,ch,.66,1)
    if name=='B2': B.line('fiddle',mel,at,0,.74,cut=.45,slide=True); B.line('recorder',mel,at,12,.56,cut=.2); B.line('mandolin',sec,at,0,.50); vamp(at,ch,'guitar',GTR,.58,'boom'); vamp(at,ch,'uke',UKE,.44,'skip'); pad(at,ch,.44); bass(at,ch,.70,1)
    if name=='C1': B.line('clarinet',mel,at,0,.60,cut=.15,hold=.70); vamp(at,ch,'pizz',UKE,.50,'chick'); bass(at,ch,.55,1)
    if name=='D1': B.line('mandolin',mel,at,0,.74,cut=.2); B.line('clarinet',sec,at,-0,.40,hold=.8); vamp(at,ch,'uke',UKE,.46,'skip'); vamp(at,ch,'guitar',GTR,.46,'roll'); bass(at,ch,.62,1)
    if name in('A3','B3'):
        B.line('whistle',mel,at,12 if k=='A' else 0,.70,cut=.3); B.line('fiddle',mel if k=='A' else mel,at,0,.70,cut=.45,slide=True); B.line('mandolin',sec,at,0,.54); B.line('recorder',sec if k=='A' else mel,at,12,.42)
        vamp(at,ch,'guitar',GTR,.62,'boom'); vamp(at,ch,'uke',UKE,.46,'skip'); pad(at,ch,.46); bass(at,ch,.74,1)
    for b in range(8):
        x=at+b*8; fill=b==7
        if name[0] in'AB' and name!='A1':
            hit(x,'O',.62); hit(x+4,'O',.44); hit(x+2,'o',.40); hit(x+6,'o',.44); hit(x+3,'o',.20); hit(x+7,'o',.22)
            if fill: hit(x+5,'o',.36); hit(x+6.5,'o',.34); hit(x+7.5,'o',.40)
        if name in('A1','A2','B2','A3','B3','D1'): hit(x+2,'b',.55,.3); hit(x+6,'b',.62,.3)
        if name in('A3','B3'): hit(x+2,'c',.34,-.2); hit(x+6,'c',.38,-.2); hit(x+1,'j',.4,.35); hit(x+5,'j',.4,.35)
        if name=='C1': hit(x+2,'w',.32,-.3); hit(x+6,'w',.36,-.3); hit(x,'o',.34); hit(x+4,'o',.26); (hit(x+7,'w',.26,.3) if b%2 else None)
        if name=='D1': hit(x,'O',.5); hit(x+4,'O',.36); hit(x+6,'o',.34)
ln=M.len; add=M.add; rec=lambda *a,**k:B.rec(*a[:3],ln,*a[3:],**k)
wn=sorted(B.events('whistle')); add('whistle',nm(S.breath([(t,d,p,v) for t,d,p,v,*_ in wn],ln,[1,.035,.014],air=.055,airq=1.2,vib=(5.8,24,.20),glide=.010,attack=.012,release=.035,tongue=.45,wander=6)),1.5,-.06,[('hp',400)],-8)
add('fiddle',nm(rec('fiddle',0,110)),1.0,.22,[('hp',190),('peak',2800,-2,.8),('high',7000,-3)],-9)
add('recorder',nm(rec('recorder',0,74)),-7,-.30,[('hp',400),('high',6000,-2)],-8)
add('mandolin',nm(rec('mandolin',16,25)),-3.0,-.42,[('hp',180)],-11)
add('clarinet',nm(rec('clarinet',0,71)),-6.5,.12,[('hp',130)],-9)
add('pizz',nm(rec('pizz',20,45)),-5.0,-.25,[('hp',150)],-9)
add('uke',nm(rec('uke',8,24)),-6.5,.45,[('hp',220),('peak',500,-2,1)],-13)
add('guitar',nm(rec('guitar',0,25)),-4.5,-.22,[('hp',85),('peak',220,-2,.9),('high',5000,2)],-15)
add('squeeze',nm(rec('squeeze',0,21)),-14,.30,[('hp',220),('lp',4200)],-10)
add('bass',nm(rec('bass',0,32)),1.0,0,[('hp',40),('low',95,2)],-24)
add('drums',S.drums(dr,ln),-4.5,.04,[('hp',55)],-13)
y=M.finish(rt=.95,size=.8,bright=.45,dry=4,eq=[('peak',500,-1.5,.7),('low',120,1.5),('high',8000,2)])
for n,a,b in M.names: print(f'   {n:9s} loud parts {a:.1f} dB, peak {b:.1f}')
print(M.report); look(y,'English'); so.write('english.wav',y,48000,subtype='FLOAT')
