#!/bin/sh
# Plays, mixes and packs the three tunes again. On Ubuntu or Debian:
#   sudo apt install fluidsynth musescore-general-soundfont-lossless lame gcc
#   pip install numpy scipy soundfile pyloudnorm
set -e
cd "$(dirname "$0")"
gcc -O3 -march=native -ffast-math -fopenmp strings.c -o strings -lm
for t in english danish persian; do python3 $t.py; done
python3 encode.py ../public/music
rm -f strings english.wav danish.wav persian.wav
