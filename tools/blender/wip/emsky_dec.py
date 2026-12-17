import bpy, numpy as np
im = bpy.data.images.load('/tmp/claude-0/s/802361819598/scratchpad/ph/em/belfast_sunset_puresky_4k.hdr'); w,h=im.size
a=np.empty(w*h*4,np.float32); im.pixels.foreach_get(a)
np.save('/tmp/claude-0/s/802361819598/scratchpad/ph/em/bf4k.npy', a.reshape(h,w,4)[...,:3].astype(np.float16))
print(w,h)
