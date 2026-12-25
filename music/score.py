"""Tunes written down the way folk musicians do (a small part of ABC notation).
   Letters are notes: C is middle c, c an octave higher, ' and , go further. A number is the length in units,
   / halves it. ^ sharp, _ flat, = natural, k koron (lower by about a quarter tone). z rests, (3 triplet, ~ ornament, . short."""
import re
BASE={'C':60,'D':62,'E':64,'F':65,'G':67,'A':69,'B':71}
TOK=re.compile(r"\s*(?:(\|+:?|:\|+)|(\(3)|(~)?(\.)?(!)?([\^_=k]?)([A-Ga-gz])([,']*)(\d*)(/*)(\d*)(-?))")
KORON=-0.55
class Note:
    __slots__=('t','d','p','orn','short','acc')
    def __init__(s,t,d,p,orn=False,short=False,acc=False): s.t,s.d,s.p,s.orn,s.short,s.acc=t,d,p,orn,short,acc
    def __repr__(s): return f'{s.t:g}+{s.d:g}:{s.p:g}'
def tune(text,key={},bar=None,pickup=0,name=''):
    """[Note], length. bar: units in a bar, checked. Accidentals last until the end of the bar."""
    text=re.sub(r'#.*','',text); i=0; t=0.0; out=[]; acc={}; start=0.0; trip=0; tie=None; n=0
    text=text.strip()
    while i<len(text):
        m=TOK.match(text,i)
        if not m or m.end()==i:
            if text[i:].strip()=='' : break
            raise ValueError(f'{name}: cannot read {text[i:i+20]!r}')
        i=m.end(); b,tr,orn,dot,ac,a,l,o,num,sl,den,ti=m.groups()
        if b:
            if bar and abs(t-start-(pickup if n==0 and pickup else bar))>1e-6: raise ValueError(f'{name}: bar {n} lasts {t-start:g}, not {bar} ... {text[max(0,i-40):i]!r}')
            start=t; acc={}; n+=1; continue
        if tr: trip=3; continue
        d=float(num or 1)
        if sl: d/= float(den) if den else 2**len(sl)
        if trip: d*=2/3; trip-=1
        if l!='z':
            L=l.upper(); p=BASE[L]+(12 if l.islower() else 0)+12*o.count("'")-12*o.count(',')
            k=(L,p)
            if a: acc[k]={'^':1,'_':-1,'=':0,'k':KORON}[a]
            p+=acc.get(k,key.get(L,0))
            if tie and abs(tie.p-p)<1e-6: tie.d+=d
            else: out.append(Note(t,d,p,bool(orn),bool(dot),bool(ac)))
            tie=out[-1] if ti else None
        t+=d
    if t>start+1e-6 and bar and abs(t-start-bar)>1e-6: raise ValueError(f'{name}: last bar lasts {t-start:g}')
    return out,t
G={'F':1}; Dmaj={'F':1,'C':1}; Em={'F':1}
CH={'':(0,4,7),'m':(0,3,7),'7':(0,4,7,10),'m7':(0,3,7,10),'5':(0,7),'6':(0,4,7,9),'sus':(0,5,7)}
ROOT={'C':0,'C#':1,'Db':1,'D':2,'Eb':3,'E':4,'F':5,'F#':6,'G':7,'Ab':8,'A':9,'Bb':10,'B':11}
def chord(c):
    """'Am7/G' -> root, tones, bass (all 0-11)"""
    m=re.match(r'([A-G][#b]?)(m7|m|7|5|6|sus)?(?:/([A-G][#b]?))?$',c)
    r=ROOT[m[1]]; return r,[(r+x)%12 for x in CH[m[2] or '']],ROOT[m[3]] if m[3] else r
def changes(text,bar):
    """'G | C D7 | ...' -> [(start, length, name)]"""
    out=[]; t=0
    for b in text.strip().strip('|').split('|'):
        cs=b.split(); 
        for c in cs: out.append((t,bar/len(cs),c)); t+=bar/len(cs)
    return out,t
