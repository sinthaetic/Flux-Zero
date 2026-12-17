import bpy, numpy as np
im = bpy.data.images.load('/tmp/claude-0/s/802361819598/scratchpad/ph/shanghai_bund_4k.hdr'); w,h=im.size
a=np.empty(w*h*4,np.float32); im.pixels.foreach_get(a)
a=a.reshape(h,w,4)[::-1,:,:3]
a=a.reshape(h//4,4,w//4,4,3).mean((1,3))
np.save('/tmp/claude-0/s/802361819598/scratchpad/ph/sb1k.npy', a.astype(np.float32))
