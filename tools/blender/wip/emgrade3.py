import numpy as np, math, sys
from PIL import Image
D='ph/em/'
def grade(a, ex=0.22, sat=2.1, glow=0.7):
    h,w,_=a.shape
    b=a*ex
    l=(b*[0.2126,0.7152,0.0722]).sum(-1,keepdims=True)
    b=l+(b-l)*sat
    k=np.clip(l/(l+0.6),0,1)
    t=np.array([1.7,0.36,0.78])*(1-k)+np.array([1.6,0.7,0.3])*k
    b=b*t
    v=(np.arange(h)[:,None,None]+0.5)/h
    s=np.clip(v/0.5,0,1)
    b=b*(0.3+0.9*s**2.2)
    up=(v<0.5)
    b=b+np.array([1.0,0.3,0.08])*glow*np.exp(-((v-0.5)/0.035)**2)*up+np.array([0.9,0.12,0.35])*glow*0.5*np.exp(-((v-0.5)/0.14)**2)*up
    return np.clip(b,0,None).astype(np.float32)
def aces(x):
    x=x*0.8; return np.clip((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0,1)
if __name__=='__main__':
    a0=np.load(D+'bf4k.npy').astype(np.float32)[::-1][::4,::4]
    g=grade(a0); t=aces(g)**(1/2.2)
    Image.fromarray((t[:300]*255).astype(np.uint8)).save(D+'grade3.png')
