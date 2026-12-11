const fs = require('fs');
for (const f of process.argv.slice(2)) {
  const b = fs.readFileSync(f); const jl = b.readUInt32LE(12);
  const j = JSON.parse(b.slice(20, 20 + jl).toString());
  const off = 20 + jl; const bl = b.readUInt32LE(off); const bin = b.slice(off + 8, off + 8 + bl);
  j.buffers = [{ byteLength: bin.length, uri: 'data:application/octet-stream;base64,' + bin.toString('base64') }];
  fs.writeFileSync(f.replace(/\.glb$/, '.gltf.json'), JSON.stringify(j));
  console.log(f, '->', fs.statSync(f.replace(/\.glb$/, '.gltf.json')).size);
}
