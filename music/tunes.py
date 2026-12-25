"""The melodies, in the notation that score.py reads."""
from score import *
# ---- English: a hornpipe in G, and one in E minor behind it ---------------------------------------------
EN_A='''B2 B A G2 B d | e2 e d c2 e c | B2 g2 d2 B c | d c B A F2 D G |
        B2 B A G2 B d | e2 e d c2 e g | f e d c d c A F | G2 B2 G2 D G |'''
EN_Ac='G | C | G | G D7 | G | C | D7 | G'
EN_B='''g2 g f e2 g2 | f2 f e d2 f2 | e2 e d c2 e g | f2 d2 d2 e f |
        g2 g f e2 g2 | f2 f e d2 g a | b2 g e d B A c | B2 G2 G2 B d |'''
EN_Bc='Em | D | C | D | Em | Bm G | G D7 | G'
EN_C='''E2 G E B2 A G | F2 A F D2 E F | G2 B G E2 E G | A G F E ^D2 B,2 |
        E2 G E B2 A G | F2 A F d2 c A | B e d B A F ^D F | E2 G2 E2 z2 |'''
EN_Cc='Em | D | Em | B7 | Em | D7 | Em B7 | Em'
EN_D='''G2 B d g2 d B | d2 f d A2 F A | c2 e c G2 E G | F2 B2 ^d2 B2 |
        e2 g e B2 G B | c2 e c A2 E A | B ^d B A F E ^D F | E2 e2 E2 z2 |'''
EN_Dc='G | D | C | B7 | Em | Am | B7 | Em'
# ---- Danish: a hopsa in D, its trio in G, and a turn through B minor -------------------------------------
DA_A='''d2 f d A2 d A | F2 A F D2 A2 | B2 g B A2 f A | G2 e G F2 A2 |
        d2 f d A2 d A | B2 d B G2 B2 | A f e d c A B c | d2 f2 d2 z2 |'''
DA_Ac='D | D | G D | A7 D | D | G | A7 | D'
DA_B='''a2 f2 d2 f a | g f e d c2 A2 | g2 e2 c2 e g | f e d c d2 A2 |
        a2 f2 d2 f a | b a g f e2 g2 | f d A d e c A c | d2 f2 d2 z2 |'''
DA_Bc='D | A7 | A7 | D | D | Em | D A7 | D'
DA_C='''B4 d4 | g4 d2 B2 | c4 e4 | e2 d2 B4 | c4 A4 | F2 A2 d2 c2 | B4 G4 | A6 d2 |
        B4 d4 | g4 b2 g2 | e4 c2 e2 | d4 B2 d2 | c2 e2 d2 c2 | B2 d2 A2 c2 | G4 B4 | G6 z2 |'''
DA_Cc='G | G | C | G | Am | D7 | G | D7 | G | G | C | G | Am D7 | G D7 | G | G'
DA_D='''B2 d B f2 d B | A2 c A F2 A c | G2 B G D2 G B | F2 ^A F c2 ^A2 |
        B2 d B f2 d B | e2 c A E2 A c | d2 B G c2 A G | F2 A2 d2 z2 |'''
DA_Dc='Bm | F#m | G | F# | Bm | A | G A7 | D'
# ---- Persian: a reng (dance) in Bayat-e Esfahan on D: E, F, G, A, B koron, C sharp ------------------------
ESF={'B':KORON,'C':1}
FA_A='''A4 A2 B2 A2 G2 | A4 F2 G2 F2 E2 | F4 F2 G2 F2 E2 | F2 E2 D2 C2 D2 E2 |
        A4 A2 B2 A2 G2 | A2 d2 c2 d2 c2 B2 | A2 G2 F2 G2 F2 E2 | D6 D4 z2 |'''
FA_B='''A4 B2 =c4 B2 | A2 B2 =c2 d6 | d4 =c2 e2 d2 =c2 | B2 =c2 d2 =c2 B2 A2 |
        A4 B2 =c4 d2 | e4 d2 f2 e2 d2 | e2 d2 =c2 d2 =c2 B2 | A6 A4 z2 |'''
FA_C='''d4 c2 d4 e2 | f4 e2 f2 e2 d2 | c2 d2 e2 d2 c2 B2 | A6 A2 B2 c2 |
        d4 c2 d2 e2 f2 | g4 f2 e2 f2 d2 | c2 d2 B2 A2 G2 F2 | G2 F2 E2 D4 z2 |'''
