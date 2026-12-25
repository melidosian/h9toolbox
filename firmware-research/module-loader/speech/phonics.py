"""Build H9SAY002 from recorded speech and CMU letter-to-sound decisions.

No synthesizer or pronunciation library runs on the host during playback.
The radio reads one decision record at a time from the existing NOR cache.
"""
import binascii
import json
import re
import struct
from hashlib import sha256
from pathlib import Path
from .pack import wav, RATE, MAX_BYTES

# Independent 64-sample IMA blocks. The first sample is literal. Restarting
# the predictor in each block lets the reader seek or interrupt at any time.
STEPS = (7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,
         60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,
         307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,
         1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,
         4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,
         12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767)
DELTA = (-1,-1,-1,-1,2,4,6,8)


def encode(pcm):
    if not pcm or len(pcm)%2 or len(pcm)>20*RATE:
        raise ValueError('Invalid audio length')
    pcm += bytes(-len(pcm)%896)
    out = bytearray(len(pcm)//896*256)
    index = 0
    for i, samples in enumerate(struct.iter_unpack('<64h', pcm)):
        at = i//7*256 + i%7*36
        pred = samples[0]
        struct.pack_into('<hB', out, at, pred, index)
        for j, sample in enumerate(samples[1:]):
            step = STEPS[index]
            level = min(7, abs(sample-pred)*4//step)
            change = (step*(2*level+1))>>3
            code = level + (8 if sample<pred else 0)
            pred = max(-32768,min(32767,pred+(-change if code&8 else change)))
            index = max(0,min(88,index+DELTA[level]))
            out[at+4+j//2] |= code << (4*(j%2))
    return out


def model(root):
    # Only textual pronunciation data, never execute downloaded C sources.
    def source(name, digest):
        raw = (root/name).read_bytes()
        if sha256(raw).hexdigest()!=digest:
            raise ValueError('Unexpected CMU letter-to-sound source '+name)
        return raw.decode()
    c = source('cmu_lts_model.c','a211a7b28d37041edeae5dd4be983431ef6d3b4c6e2adc84ee05c26f227f8fc9')
    h = source('cmu_lts_model.h','bf65916623ea4dbcc40ae2782657e265d1d582e19ec513ec8a3ae75700633f1b')
    rules = source('cmu_lts_rules.c','148777abbaeff9c566ee4fd18886f829d0d56c8a751800467aa7e6e0c0fef8bd')
    ids = {name:int(a,16)+256*int(b,16) for name,a,b in
           re.findall(r'#define (LTS_STATE_\w+) (0x\w+),(0x\w+)',h)}
    phones = re.findall(r'"([a-z0-9-]+)"',rules.split('phone_table')[1].split('NULL')[0])
    roots = list(map(int,re.findall(r'(\d+), /\* [a-z] \*/',rules)))
    nodes = []
    for line in c.splitlines():
        fields = [s.strip() for s in line.split(',')]
        if fields[0]=='255':
            nodes.append(phones[int(fields[1])])
        elif fields[0] in ('1','2','3','4','5','6'):
            test = ord(fields[1][1].upper())
            nodes.append((int(fields[0]),test,ids[fields[2]],ids[fields[3]]))
    if len(roots)!=26 or len(nodes)!=25504:
        raise ValueError('Incomplete model')
    return roots,nodes


def build(manifest, sources):
    doc = json.loads(manifest.read_text())
    clips,aliases = doc['clips'],doc['pronunciations']
    roots,nodes = model(sources)
    names = sorted([*clips,*aliases])
    if len(set(names))!=len(names) or not 1<=len(names)<=4096:
        raise ValueError('Invalid vocabulary')
    base = 1+(len(names)+3)//4
    first = base+(len(nodes)+31)//32
    data = bytearray(first*256)
    struct.pack_into('<8s4H26H',data,0,b'H9SAY002',RATE,len(names),first,2,*roots)

    def append(pcm):
        start = len(data)//256
        data.extend(encode(pcm))
        if len(data)//256*260 > MAX_BYTES:
            raise ValueError('Speech exceeds resource slot')
        return start, len(data)//256-start

    append(bytes(2*896))  # two silent pages between phonetic words
    units = {k:append(wav(manifest.parent/clips[k])) for k in sorted(clips)}
    for i,name in enumerate(names):
        seq = aliases.get(name,[name])
        if not re.fullmatch(r'[A-Z0-9@+./%&-]{1,31}',name) or not 1<=len(seq)<=8:
            raise ValueError('Invalid entry '+name)
        off = 256+64*i
        struct.pack_into('<32s',data,off,name.encode())
        for j,k in enumerate(seq):
            struct.pack_into('<HH',data,off+32+4*j,*units[k])
    sounds = {k:wav(manifest.parent/path) for k,path in doc['sounds'].items()}
    spans = {'epsilon':(0,0)}
    for i,node in enumerate(nodes):
        off = base*256+8*i
        if isinstance(node,tuple):
            struct.pack_into('<BBHH',data,off,*node)
        else:
            if node not in spans:
                spans[node] = append(b''.join(sounds[p] for p in node.split('-')))
            struct.pack_into('<HH',data,off+2,*spans[node])
    return b''.join(struct.pack('<HH',i,binascii.crc_hqx(page,0))+page
                    for i,(page,) in enumerate(struct.iter_unpack('256s',data)))


if __name__=='__main__':
    import sys
    manifest,src,target = map(Path,sys.argv[1:])
    result = build(manifest,src)
    target.write_bytes(result)
    print(f'{len(result):,} bytes, {MAX_BYTES-len(result):,} free')
