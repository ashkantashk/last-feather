"""From the finished loop to a small file. A quarter of a second of the other end is kept on either side,
so that it does not matter how much silence a decoder adds in front: the loop fits wherever it is cut."""
import sys, subprocess, numpy as np, soundfile as so, os
SR=48000; P=SR//4
for name,out,rate in (('english','hornpipe',96),('danish','hopsa',96),('persian','reng',112)):
    y,_=so.read(name+'.wav',dtype='float32'); z=np.concatenate([y[-P:],y,y[:P]]); r=np.random.default_rng(1)
    z=np.clip(z+(r.random(z.shape)-r.random(z.shape))/32768,-1,1); so.write('loop.wav',z,SR,subtype='PCM_16'); mp3=sys.argv[1]+'/'+out+'.mp3'
    subprocess.run(['lame','--quiet','--abr',str(rate),'-q','0','-m','j','--resample','48','loop.wav',mp3],check=True); os.remove('loop.wav')
    print(f'{out}: {os.path.getsize(mp3)/1024:.0f} KB, the loop is {len(y)} samples long at {SR} a second (see TUNES in public/js/music.js)')
