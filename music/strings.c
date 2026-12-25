/* Strings that are struck or plucked, note by note: every string of a course is a set of partials that die away
   at their own speed. Reads notes, writes stereo floats at 48 kHz.
   gcc -O3 -march=native -ffast-math -fopenmp strings.c -o strings -lm */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#define SR 48000.0
typedef struct { double t, f, v, pan, hold; int kind; } Note;
typedef struct {
  int n; double cents[4];      /* strings in a course, and how far each is off */
  double B, Bref;              /* stiffness, at this pitch */
  double pos;                  /* where it is hit or plucked, as a part of its length */
  int pluck;                   /* 1: pulled aside and let go; 0: hit */
  double tc;                   /* how long the hammer touches, or how round the plectrum is: ms */
  double b1, b2, low;          /* loss: per second, and with the square of the frequency; low notes ring longer */
  double tick, tickf, tickms;  /* the noise of the touch */
  double rel;                  /* how fast it stops once damped, per second; 0: never damped */
  double top;                  /* no partials above this */
} Kind;
static const Kind K[] = {
  /* 0 santur, light hammers  */ {4,{-2.1,-0.6,0.5,1.9}, 0.00011,440, 0.108, 0, 0.30, 1.30,2.5e-7,0.50, 0.060,3600,1.8, 0,    13500},
  /* 1 santur, soft: tremolo  */ {4,{-2.1,-0.6,0.5,1.9}, 0.00011,440, 0.120, 0, 0.50, 1.40,3.2e-7,0.50, 0.026,2600,2.4, 0,    11000},
  /* 2 tar: skin and quill    */ {2,{-1.4,1.3,0,0},      0.00016,330, 0.130, 1, 0.16, 3.6, 9.0e-7,0.35, 0.10, 2100,5.0, 26,   11000},
  /* 3 setar                  */ {2,{-0.9,1.0,0,0},      0.00020,330, 0.155, 1, 0.12, 2.7, 6.5e-7,0.35, 0.07, 3600,3.0, 22,   12000},
  /* 4 oud, bass              */ {2,{-1.0,0.9,0,0},      0.00005,110, 0.170, 1, 0.42, 2.6, 2.6e-6,0.45, 0.06, 1100,7.0, 18,    6000},
  /* 5 mandolin / cittern     */ {2,{-1.7,1.6,0,0},      0.00018,440, 0.120, 1, 0.17, 3.0, 5.5e-7,0.40, 0.07, 3000,3.2, 30,   12000},
  /* 6 steel guitar           */ {1,{0,0,0,0},           0.00012,196, 0.150, 1, 0.22, 1.3, 9.0e-7,0.45, 0.06, 2300,4.0, 30,   10000},
  /* 7 gut or nylon guitar    */ {1,{0,0,0,0},           0.00004,196, 0.190, 1, 0.40, 2.0, 2.4e-6,0.45, 0.05, 1500,6.0, 26,    7000},
};
static double rnd(unsigned *s) { *s = *s * 1664525u + 1013904223u; return (*s >> 8) / 16777216.0; }
int main(int c, char **a) {
  if (c < 4) return 1;
  double len = atof(a[3]); long N = (long)(len * SR);
  FILE *f = fopen(a[1], "r"); int cap = 1 << 16, n = 0; Note *q = malloc(cap * sizeof *q);
  while (n < cap && fscanf(f, "%lf %lf %lf %lf %lf %d", &q[n].t, &q[n].f, &q[n].v, &q[n].pan, &q[n].hold, &q[n].kind) == 6) n++;
  fclose(f);
  float *out = calloc(N * 2, sizeof(float));
  #pragma omp parallel
  {
    float *mine = calloc(N * 2, sizeof(float));
    #pragma omp for schedule(dynamic, 8)
    for (int i = 0; i < n; i++) {
      Note z = q[i]; const Kind *k = &K[z.kind]; unsigned s = 7919u * (i + 3) + 12345u;
      for (int j = 0; j < 9; j++) rnd(&s);
      double reach = pow(z.f / k->Bref, k->low);           /* high strings lose their energy sooner */
      double B = k->B * pow(z.f / k->Bref, 1.6);
      double pos = k->pos * (1 + 0.10 * (rnd(&s) - 0.5));
      double tc = k->tc * 1e-3 * (1.45 - 0.75 * z.v) * (1 + 0.12 * (rnd(&s) - 0.5));
      static __thread float re[1024], im[1024], cr[1024], ci[1024]; int m = 0;
      double slow = 1e9;
      for (int st = 0; st < k->n; st++) {
        double f0 = z.f * pow(2, (k->cents[st] * (z.f > 700 ? 0.8 : 1) + 0.5 * (rnd(&s) - 0.5)) / 1200);
        double share = (1 + 0.25 * (rnd(&s) - 0.5)) / k->n;
        for (int p = 1; p < 200 && m < 1016; p++) {
          double fp = p * f0 * sqrt(1 + B * p * p); if (fp > k->top) break;
          double amp = fabs(sin(M_PI * p * pos));
          if (k->pluck) amp *= 1.0 / p / (1 + pow(fp * tc * 2.2, 2));      /* pulled aside, over a round edge */
          else { double x = 2 * fp * tc; amp *= fabs(x - 1) < 1e-3 ? M_PI / 4 : fabs(cos(M_PI * x / 2) / (1 - x * x)); amp *= 0.55; }
          amp *= share * (1 + 0.2 * (rnd(&s) - 0.5));
          double sig = k->b1 * reach * (1 + 0.18 * (rnd(&s) - 0.5)) + k->b2 * fp * fp; if (sig < slow) slow = sig;
          double g = exp(-sig / SR), w = 2 * M_PI * fp / SR, ph = k->pluck ? M_PI / 2 + 0.5 * (rnd(&s) - 0.5) : 0.6 * (rnd(&s) - 0.5);
          re[m] = amp * cos(ph); im[m] = amp * sin(ph); cr[m] = g * cos(w); ci[m] = g * sin(w); m++;
        }
      }
      while (m & 7) { re[m] = im[m] = cr[m] = ci[m] = 0; m++; }
      double life = 7.5 / slow; if (k->rel > 0) { double x = z.hold + 7 / k->rel; if (x < life) life = x; }
      if (life > 9) life = 9;
      long n0 = (long)(z.t * SR), L = (long)(life * SR);
      double gl = cos((z.pan + 1) * M_PI / 4) * z.v, gr = sin((z.pan + 1) * M_PI / 4) * z.v, vol = 1, rel = k->rel > 0 ? exp(-k->rel / SR) : 1;
      long hold = k->rel > 0 ? (long)(z.hold * SR) : L; double lp = 0, hp = 0;
      double wn = 1 - exp(-2 * M_PI * k->tickf * 1.6 / SR), wh = 1 - exp(-2 * M_PI * k->tickf * 0.6 / SR);
      long tl = (long)(k->tickms * 1e-3 * SR * 6);
      for (long x = 0; x < L; x++) {
        float sum = 0;
        #pragma omp simd reduction(+:sum)
        for (int j = 0; j < m; j++) { float r = re[j] * cr[j] - im[j] * ci[j]; im[j] = re[j] * ci[j] + im[j] * cr[j]; re[j] = r; sum += im[j]; }
        double y = sum;
        if (x < tl) { double e = exp(-x / (k->tickms * 1e-3 * SR)), w = (2 * rnd(&s) - 1); lp += wn * (w - lp); hp += wh * (lp - hp); y += k->tick * e * (lp - hp) * 3; }
        if (x < 24) y *= x / 24.0;
        if (x > hold) vol *= rel;
        long at = n0 + x; if (at < 0) continue; if (at >= N) break;
        mine[2 * at] += (float)(y * vol * gl); mine[2 * at + 1] += (float)(y * vol * gr);
        if ((x & 4095) == 0) for (int j = 0; j < m; j++) if (fabsf(re[j]) + fabsf(im[j]) < 1e-9f) re[j] = im[j] = 0;
      }
    }
    #pragma omp critical
    for (long x = 0; x < 2 * N; x++) out[x] += mine[x];
    free(mine);
  }
  f = fopen(a[2], "wb"); fwrite(out, sizeof(float), 2 * N, f); fclose(f); return 0;
}
