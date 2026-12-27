"""Builds src/components/landing/glassMark.bin: the app icon (five strands that
join into an arrow) as a 3D mesh for the landing page.

    pip install numpy scikit-image && python3 tool/build_glass_mark.py

The centre lines are traced from the 1888 px icon. File layout, little endian:
uint32 vertices, uint32 indices, int16 xyz (icon pixels, y up, centred),
int8 normal xyz, uint8 strand (0-4), uint8 place along the strand (0-255),
uint8 how clearly the point belongs to one strand (0-255), padding to 2 bytes,
uint16 indices.
"""
import pathlib
import numpy as np
from skimage.measure import marching_cubes

CX, CY, R, K, STEP = 945, 945, 80, 60, 18
half = [
    [(150, 457, 0), (300, 462, 0), (480, 520, 0), (640, 640, 0), (800, 790, 0), (960, 895, 0), (1150, 945, 0)],
    [(917, 425, 0), (965, 560, 0), (1060, 740, 0), (1200, 880, 0), (1400, 945, 0)],
]
mirror = lambda pts: [(x, 2 * CY - y, z) for x, y, z in pts]
# Strand order: top left, top, middle, bottom, bottom left.
strands = [half[0], half[1], [(150, 945, 0), (1150, 945, 0)], mirror(half[1]), mirror(half[0])]
shaft = [(1000, 945, 0), (1738, 945, 0)]
head = [[(1738, 945, 0), (1525, 728, 0)], [(1738, 945, 0), (1525, 1162, 0)]]


def curve(pts, n=14):
    p = np.array(pts, float)
    if len(p) == 2:
        return np.linspace(p[0], p[1], 24)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1 : i + 3]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    return np.array(out + [p[-2]])


def dist(q, line):
    """Distance from points q to a polyline, and the place along it (0..1)."""
    best, where = np.full(len(q), 1e9), np.zeros(len(q))
    for i in range(len(line) - 1):
        a, ab = line[i], line[i + 1] - line[i]
        t = np.clip(((q - a) @ ab) / (ab @ ab), 0, 1)
        d = np.linalg.norm(q - a - t[:, None] * ab, axis=1)
        m = d < best
        best[m], where[m] = d[m], (i + t[m]) / (len(line) - 1)
    return best, where


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


lines = [curve(s) for s in strands]
joined = lines + [curve(shaft)]
heads = [curve(h) for h in head]


def field(q):
    f = None
    for line in joined:
        d = dist(q, line)[0]
        f = d if f is None else smin(f, d, K)
    for line in heads:  # the arrow keeps its crisp corner
        f = smin(f, dist(q, line)[0], 22)
    return f - R


ax = [np.arange(40, 1860, STEP), np.arange(315, 1580, STEP), np.arange(-120, 121, STEP)]
grid = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3).astype(float)
vol = field(grid).reshape([len(a) for a in ax])
v, f, _, _ = marching_cubes(vol, 0, spacing=(STEP,) * 3)
v += [a[0] for a in ax]
# Measured over a wide step, so that highlights stay smooth where strands meet.
n = np.stack([field(v + e) - field(v - e) for e in np.eye(3) * 16.0], -1)
n /= np.linalg.norm(n, axis=1, keepdims=True)
ds = np.stack([dist(v, line)[0] for line in lines])
strand = ds.argmin(0)
near = np.sort(ds, 0)
own = np.clip((near[1] - near[0]) / 90, 0, 1)  # 0 where two strands meet
place = np.choose(strand, [dist(v, line)[1] for line in lines])
flip = np.array([1, -1, -1])
pos = (v - [CX, CY, 0]) * flip
nor = n * flip
tri = f.astype(np.uint16)
a, b, c = (pos[tri[:, i]] for i in range(3))
if (np.cross(b - a, c - a) * nor[tri[:, 0]]).sum() < 0:
    tri = tri[:, ::-1]
assert len(v) < 65536
out = pathlib.Path(__file__).parent.parent / "src/components/landing/glassMark.bin"
body = np.array([len(v), tri.size], "<u4").tobytes() + pos.round().astype("<i2").tobytes()
body += (nor * 127).round().astype("i1").tobytes() + strand.astype("u1").tobytes() + (place * 255).round().astype("u1").tobytes()
body += (own * 255).round().astype("u1").tobytes()
body += b"\0" * (len(body) % 2) + tri.astype("<u2").tobytes()
out.write_bytes(body)
print(len(v), "vertices", tri.size // 3, "triangles", len(body), "bytes")
