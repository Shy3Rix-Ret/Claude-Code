import librosa, numpy as np, json
y, sr = librosa.load('audio.wav', sr=22050, mono=True)
hop=128
S = np.abs(librosa.stft(y, n_fft=2048, hop_length=hop))
f = librosa.fft_frequencies(sr=sr, n_fft=2048)
t = librosa.times_like(S[0], sr=sr, hop_length=hop)
def band(lo,hi):
    e = np.log1p(S[(f>=lo)&(f<hi)].sum(0))
    return e
def flux(e):
    d = np.maximum(0, np.diff(e, prepend=e[0]))
    return d
low = band(25,120); hi = band(1800,8000); mid=band(200,1500)
lf = flux(low); hf = flux(hi)
# smooth flux a bit
def sm(x,k=3): return np.convolve(x, np.ones(k)/k, mode='same')
lf=sm(lf); hf=sm(hf)
def peaks(x, thr, mindist):
    pk = librosa.util.peak_pick(x, pre_max=6, post_max=6, pre_avg=20, post_avg=20, delta=thr, wait=mindist)
    return pk
kp = peaks(lf/lf.max(), 0.12, int(0.12*sr/hop))
sp = peaks(hf/hf.max(), 0.15, int(0.12*sr/hop))
print('kicks', len(kp), np.round(t[kp],3).tolist())
print('kstr', np.round(lf[kp]/lf.max(),2).tolist())
print('snares', len(sp), np.round(t[sp],3).tolist())
print('sstr', np.round(hf[sp]/hf.max(),2).tolist())
# envelopes at 60fps
fps=60; n=int(len(y)/sr*fps)+1
tt=np.arange(n)/fps
def env(e):
    e=(e-np.percentile(e,5))/(np.percentile(e,99.5)-np.percentile(e,5)); e=np.clip(e,0,1)
    return np.interp(tt,t,e)
rms = librosa.feature.rms(y=y, hop_length=hop)[0]
out={'fps':fps,'dur':len(y)/sr,'low':np.round(env(low),3).tolist(),'hi':np.round(env(hi),3).tolist(),'mid':np.round(env(mid),3).tolist(),'rms':np.round(env(rms),3).tolist(),
 'kicks':[[round(float(t[i]),3), round(float(lf[i]/lf.max()),2)] for i in kp],
 'snares':[[round(float(t[i]),3), round(float(hf[i]/hf.max()),2)] for i in sp]}
json.dump(out, open('audio.json','w'))
