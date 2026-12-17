import numpy as np
from PIL import Image
def aces(x):
    x=x*0.8; return np.clip((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0,1)
def grade(a, ex=0.05):
    h=a.shape[0]
    b=a*ex
    l=(b*[0.2126,0.7152,0.0722]).sum(-1,keepdims=True)
    # himlens mjuka sken dras ned, stjärnorna (små ljusa punkter) får stå kvar
    base=np.median(l.reshape(h,-1),axis=1)[:,None,None]
    b=b*np.clip(l/(base+1e-6),0,50)**0.6*0.7
    l=(b*[0.2126,0.7152,0.0722]).sum(-1,keepdims=True)
    b=l*np.array([0.55,0.8,1.35])*0.6+b*0.4
    return np.clip(b,0,None).astype(np.float32)
if __name__=='__main__':
    a=np.load('ph/cr/qn4k.npy').astype(np.float32)[::-1][::2,::2]
    for ex in [0.04,0.08]:
        g=grade(a,ex); t=aces(g)**(1/2.2)
        Image.fromarray((t[:600,:2048]*255).astype(np.uint8)).resize((1024,300)).save(f'ph/cr/g{ex}.png')
        Image.fromarray((t[50:350,600:1400]*255).astype(np.uint8)).save(f'ph/cr/gz{ex}.png')
