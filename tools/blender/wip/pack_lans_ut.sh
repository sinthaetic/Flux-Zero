set -e; cd "$(dirname "$0")"
npx -y gltfpack@1.3.0 -i lans_ut.glb -o lans_ut_p.glb -cc -kn -km
python3 - <<'P'
import struct,json,base64
b=open('lans_ut_p.glb','rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); o=20+n; m=struct.unpack('<I',b[o:o+4])[0]
j['buffers'][0]['uri']='data:application/octet-stream;base64,'+base64.b64encode(b[o+8:o+8+m]).decode()
open('../../../public/models/lans_ut.gltf.json','w').write(json.dumps(j,separators=(',',':')))
print(j.get('extensionsUsed'),[x.get('name') for x in j['materials']],len(json.dumps(j))//1024,'kB', sum(j['accessors'][p['indices']]['count']//3 for q in j['meshes'] for p in q['primitives']),'trianglar')
P
